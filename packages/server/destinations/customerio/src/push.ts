import type {
  PushFn,
  CustomerIoEvent,
  RuntimeState,
  CustomerIoTrackClientMock,
  CustomerIoApiClientMock,
} from './types';
import type { Mapping as WalkerOSMapping, WalkerOS } from '@walkeros/core';
import {
  getMappingValue,
  isNumber,
  isObject,
  isString,
  mappedData,
  reportCause,
  stepId,
  StepError,
} from '@walkeros/core';
import { getHashServer } from '@walkeros/server-core';
import { SendEmailRequest, SendPushRequest } from 'customerio-node';

/**
 * One call to the SDK, awaited. A failure becomes a StepError with a fixed
 * message: the SDK's own error stays on `cause`, never in the message. The
 * SDK throws at once for input it refuses, which no retry can help; a failed
 * request rejects and keeps its status.
 */
async function sdk(
  message: string,
  call: () => Promise<unknown>,
): Promise<void> {
  let request: Promise<unknown>;
  try {
    request = call();
  } catch (error) {
    throw new StepError(message, { code: 'missing-input', cause: error });
  }
  try {
    await request;
  } catch (error) {
    throw new StepError(message, {
      code: 'transport',
      status: statusOf(error),
      cause: error,
    });
  }
}

/** The HTTP status of a rejected request (CustomerIORequestError), when known. */
function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  return 'statusCode' in error &&
    typeof error.statusCode === 'number' &&
    error.statusCode > 0
    ? error.statusCode
    : undefined;
}

/** The failure of a call that cannot be made without the field. */
function missing(call: string, field: string, code = 'missing-input') {
  return new StepError(`Customer.io ${call}: ${field} missing`, { code });
}

function required<T>(value: T | undefined, call: string, field: string): T {
  if (value === undefined) throw missing(call, field);
  return value;
}

export const push: PushFn = async function (
  event,
  { config, rule, data, collector, env, logger, id },
) {
  const settings = config.settings!;
  const mappingSettings = rule?.settings || {};
  const silent = rule?.silent === true;

  // Any other call for the person could create them again.
  const deletes =
    mappingSettings.destroy === true || mappingSettings.suppress === true;
  if (deletes && !silent)
    throw new StepError(
      'Customer.io destroy and suppress rules need silent: true',
      { code: 'config' },
    );
  const write = (['identify', 'page', 'addDevice'] as const).find(
    (call) => mappingSettings[call] !== undefined,
  );
  if (deletes && write)
    throw new StepError(
      `Customer.io ${write} in a destroy or suppress rule could create the person again`,
      { code: 'config' },
    );

  const envTyped = env as
    | {
        trackClient?: CustomerIoTrackClientMock;
        apiClient?: CustomerIoApiClientMock;
      }
    | undefined;
  const trackClient = envTyped?.trackClient || settings._trackClient;
  const apiClient = envTyped?.apiClient || settings._apiClient;

  if (!trackClient)
    throw new StepError('Customer.io TrackClient not initialized', {
      code: 'not-ready',
    });

  const state: RuntimeState = settings._state || {};
  // Mapped values Customer.io cannot take, named in one line at the end
  const leftOut: string[] = [];

  /** The fields a mapping resolves to: none when it resolves to no object. */
  const fields = async (
    mapping: WalkerOSMapping.Value,
  ): Promise<WalkerOS.AnyObject> => {
    const value = await getMappingValue(event, mapping, { collector });
    return isObject(value) ? value : {};
  };

  // 1. Resolve identity from event
  const identity = async (key: 'customerId' | 'anonymousId') => {
    const mapping = settings[key];
    if (!mapping) return undefined;
    const value = await getMappingValue(event, mapping, { collector });
    const resolved = resolveId(value);
    if (resolved === undefined && value) leftOut.push(key);
    return resolved;
  };
  const customerId = await identity('customerId');
  const anonymousId = await identity('anonymousId');

  if (customerId === undefined && anonymousId === undefined)
    throw new StepError('Customer.io requires customerId or anonymousId', {
      code: 'missing-input',
    });

  // What every event carries: its time, and the id a resend is dropped by
  const stamp = async (
    suffix = '',
  ): Promise<Pick<CustomerIoEvent, 'id' | 'timestamp'>> =>
    event.timestamp
      ? {
          ...(event.id && {
            id: await toUlid(event.timestamp, `${event.id}${suffix}`),
          }),
          timestamp: Math.floor(event.timestamp / 1000),
        }
      : {};

  // 2. Identify -- rule-level overrides destination-level
  if (mappingSettings.identify !== undefined)
    required(customerId, 'identify', 'customerId');
  if (customerId !== undefined && !deletes) {
    const mapping = mappingSettings.identify ?? settings.identify;
    const resolved =
      mapping === undefined
        ? undefined
        : await getMappingValue(event, mapping, { collector });
    const attributes = isObject(resolved) ? resolved : undefined;
    if (mappingSettings.identify !== undefined)
      required(attributes, 'identify', 'attributes');
    else if (resolved && !attributes) leftOut.push('identify');

    // An event needs the link, so the visitor's anonymous events join the person
    const tracks = !silent || mappingSettings.page !== undefined;
    if (attributes || (tracks && anonymousId !== undefined))
      await applyIdentify(
        trackClient,
        customerId,
        anonymousId,
        attributes,
        state,
      );
  }

  // 3. Page -- a track call, since trackPageView sends neither data nor time
  if (mappingSettings.page !== undefined) {
    const customer = required(customerId, 'page', 'customerId');
    const { url, ...pageData } = await fields(mappingSettings.page);
    const name = required(resolveString(url), 'page', 'url');
    // The rule's own track, if any, keeps the event's id: one id, one event
    const stamped = await stamp(silent ? '' : '-page');
    await sdk('Customer.io page failed', () =>
      trackClient.track(customer, {
        type: 'page',
        name,
        data: pageData,
        ...stamped,
      }),
    );
  }

  // 4. Destroy / Suppress / Unsuppress
  for (const call of ['destroy', 'suppress', 'unsuppress'] as const) {
    if (mappingSettings[call] !== true) continue;
    const customer = required(customerId, call, 'customerId');
    await sdk(`Customer.io ${call} failed`, () => trackClient[call](customer));
    // The person starts over, so the next identify is no repeat
    state.identities?.delete(customer);
  }

  // 5. Device management
  if (mappingSettings.addDevice !== undefined) {
    const customer = required(customerId, 'addDevice', 'customerId');
    const device = await fields(mappingSettings.addDevice);
    const deviceId = required(
      resolveId(device.deviceId),
      'addDevice',
      'deviceId',
    );
    const platform = required(
      resolveString(device.platform),
      'addDevice',
      'platform',
    );
    const attributes = isObject(device.data) ? device.data : undefined;
    if (device.data && !attributes) leftOut.push('addDevice.data');
    await sdk('Customer.io addDevice failed', () =>
      trackClient.addDevice(customer, deviceId, platform, attributes),
    );
  }
  if (mappingSettings.deleteDevice !== undefined) {
    const customer = required(customerId, 'deleteDevice', 'customerId');
    const device = await fields(mappingSettings.deleteDevice);
    const deviceId = required(
      resolveId(device.deviceId),
      'deleteDevice',
      'deviceId',
    );
    await sdk('Customer.io deleteDevice failed', () =>
      trackClient.deleteDevice(customer, deviceId),
    );
  }

  // 6. Merge -- names both people itself, so it needs no customerId
  if (mappingSettings.merge !== undefined) {
    const merge = await fields(mappingSettings.merge);
    const type = (field: string) =>
      required(resolveString(merge[field]), 'merge', field);
    const person = (field: string) =>
      required(resolveId(merge[field]), 'merge', field);
    const primaryType = type('primaryType');
    const primaryId = person('primaryId');
    const secondaryType = type('secondaryType');
    const secondaryId = person('secondaryId');
    await sdk('Customer.io mergeCustomers failed', () =>
      trackClient.mergeCustomers(
        primaryType,
        primaryId,
        secondaryType,
        secondaryId,
      ),
    );
  }

  // 7. Transactional (sendEmail / sendPush)
  if (mappingSettings.sendEmail !== undefined) {
    if (!apiClient) throw missing('sendEmail', 'settings.appApiKey', 'config');
    const request = emailRequest(await fields(mappingSettings.sendEmail));
    if (isString(request)) throw missing('sendEmail', request);
    await sdk('Customer.io sendEmail failed', () =>
      apiClient.sendEmail(request),
    );
  }
  if (mappingSettings.sendPush !== undefined) {
    if (!apiClient) throw missing('sendPush', 'settings.appApiKey', 'config');
    const request = pushRequest(await fields(mappingSettings.sendPush));
    if (isString(request)) throw missing('sendPush', request);
    await sdk('Customer.io sendPush failed', () => apiClient.sendPush(request));
  }

  // 8. Track (unless silent: true)
  if (!silent) {
    const eventData: CustomerIoEvent = {
      name: isString(rule?.name) ? rule.name : event.name,
      data:
        mappedData(
          { config, rule, data, collector, logger, id },
          { object: true },
        ).data ?? {},
      ...(await stamp()),
    };

    if (customerId !== undefined) {
      await sdk('Customer.io track failed', () =>
        trackClient.track(customerId, eventData),
      );
    } else if (anonymousId !== undefined) {
      await sdk('Customer.io trackAnonymous failed', () =>
        trackClient.trackAnonymous(anonymousId, eventData),
      );
    }
  }

  if (leftOut.length)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'not-sent' },
      'Customer.io cannot take mapped values and leaves them out',
      { event: event.name, error: leftOut.join(', ') },
    );

  settings._state = state;
};

function resolveString(value: unknown): string | undefined {
  return isString(value) && value.length > 0 ? value : undefined;
}

/** An id as mapped; a value of another type names no person. */
function resolveId(value: unknown): string | number | undefined {
  return isNumber(value) ? value : resolveString(value);
}

/** Crockford's base32, the ULID alphabet. */
const BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

const base32 = (value: bigint, length: number) =>
  value
    .toString(32)
    .padStart(length, '0')
    .replace(/./g, (digit) => BASE32[parseInt(digit, 32)]);

/**
 * The event's ULID, the same on every resend: its timestamp (ms) and a digest
 * of its id. Customer.io replaces any other id and cannot deduplicate by it.
 */
async function toUlid(timestamp: number, id: string): Promise<string> {
  const digest = await getHashServer(id, 20);
  return (
    base32(BigInt(Math.floor(timestamp)), 10) +
    base32(BigInt(`0x${digest}`), 16)
  );
}

type Identifiers = ConstructorParameters<
  typeof SendPushRequest
>[0]['identifiers'];

/** One person by any identifier: Customer.io checks which one it is. */
function isIdentifiers(value: unknown): value is Identifiers {
  return (
    isObject(value) &&
    Object.values(value).some((id) => resolveId(id) !== undefined)
  );
}

/** The SDK's request for the mapped email, or the first field it lacks. */
function emailRequest(value: WalkerOS.AnyObject): SendEmailRequest | string {
  const { identifiers } = value;
  const to = resolveString(value.to);
  if (!to) return 'to';
  if (!isIdentifiers(identifiers)) return 'identifiers';

  const template = resolveId(value.transactional_message_id);
  if (template !== undefined)
    return new SendEmailRequest({
      ...value,
      to,
      identifiers,
      transactional_message_id: template,
    });

  // Without a template the email brings its own content
  const body = resolveString(value.body);
  const subject = resolveString(value.subject);
  const from = resolveString(value.from);
  if (!body) return 'transactional_message_id';
  if (!subject) return 'subject';
  if (!from) return 'from';
  return new SendEmailRequest({
    ...value,
    to,
    identifiers,
    body,
    subject,
    from,
  });
}

/** The SDK's request for the mapped push, or the first field it lacks. */
function pushRequest(value: WalkerOS.AnyObject): SendPushRequest | string {
  const { identifiers } = value;
  if (!isIdentifiers(identifiers)) return 'identifiers';
  const template = resolveId(value.transactional_message_id);
  if (template === undefined) return 'transactional_message_id';
  return new SendPushRequest({
    ...value,
    identifiers,
    transactional_message_id: template,
  });
}

function hashAttributes(attrs: Record<string, unknown> | undefined): string {
  if (!attrs) return '';
  try {
    return JSON.stringify(attrs);
  } catch {
    return '';
  }
}

/** People whose last identify is remembered; past it the oldest is sent again. */
const MAX_IDENTITIES = 1000;

/**
 * Identify the person with the mapped attributes and the anonymous id that
 * links the visitor's earlier events, unless the person's last identify
 * already told Customer.io the same.
 */
async function applyIdentify(
  trackClient: CustomerIoTrackClientMock,
  customerId: string | number,
  anonymousId: string | number | undefined,
  attributes: Record<string, unknown> | undefined,
  state: RuntimeState,
): Promise<void> {
  const identities = (state.identities ??= new Map());
  const last = identities.get(customerId);
  const attributesHash = hashAttributes(attributes);
  const linked =
    last && (anonymousId === undefined || anonymousId === last.anonymousId);

  if (linked && (!attributes || attributesHash === last.attributesHash)) return;

  await sdk('Customer.io identify failed', () =>
    trackClient.identify(customerId, {
      ...(anonymousId !== undefined && { anonymous_id: anonymousId }),
      ...attributes,
    }),
  );

  identities.delete(customerId);
  identities.set(customerId, { anonymousId, attributesHash });
  const [oldest] = identities.keys();
  if (oldest !== undefined && identities.size > MAX_IDENTITIES)
    identities.delete(oldest);
}
