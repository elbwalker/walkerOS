import type {
  PushFn,
  PushBatchFn,
  Settings,
  RuntimeState,
  HubSpotClientMock,
  HubSpotEventRequest,
  Types,
} from './types';
import type { Destination, Logger, WalkerOS } from '@walkeros/core';
import {
  getMappingValue,
  isArray,
  isObject,
  isString,
  mappedData,
  reportCause,
  stepId,
  StepError,
} from '@walkeros/core';
import { batchOutcome, getHashServer } from '@walkeros/server-core';

/** The HubSpot batch API takes at most this many events per request. */
const MAX_BATCH = 500;

/** The property names HubSpot can hold. */
const PROPERTY_NAME = /^[a-z0-9_]{1,50}$/;

interface Prepared {
  sdk: HubSpotClientMock;
  /** The event to send; none for a silent rule. */
  request?: HubSpotEventRequest;
  /** Why HubSpot refused the contact update: fails the push after the send. */
  identifyError?: StepError;
}

/**
 * A failed HubSpot call as a StepError. The SDK's ApiException carries the
 * HTTP status as `code` and the response body in its message, so only the
 * status travels; the original error stays the cause.
 */
function hubspotError(message: string, error: unknown): StepError {
  const status =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'number'
      ? error.code
      : undefined;
  return new StepError(message, { code: 'transport', status, cause: error });
}

/** Run one HubSpot call; a failure throws a StepError. */
async function call(message: string, send: () => Promise<void>) {
  try {
    await send();
  } catch (error) {
    throw hubspotError(message, error);
  }
}

/**
 * Resolve one event: its identity, the contact update, and the event request
 * (none for a silent rule). An event without email or objectId cannot be
 * sent and fails with missing-input.
 */
async function prepare(
  event: WalkerOS.Event,
  context: Destination.PushContext<Types>,
): Promise<Prepared> {
  const { config, rule, collector, env, logger, id } = context;
  const { settings } = config;
  const sdk = env?.client || settings?._client;
  if (!isReady(settings) || !sdk)
    throw new StepError('HubSpot client not initialized', {
      code: 'not-ready',
    });

  const state: RuntimeState = settings._state || {};
  settings._state = state;
  const mappingSettings = rule?.settings || {};
  const step = stepId('destination', id);
  // Mapped lists and objects, by mapping key: HubSpot takes strings only
  const odd: string[] = [];

  // 1. Resolve identity from event
  const email = settings.email
    ? resolveString(await getMappingValue(event, settings.email, { collector }))
    : undefined;
  const objectId = settings.objectId
    ? resolveId(await getMappingValue(event, settings.objectId, { collector }))
    : undefined;

  if (!email && !objectId)
    throw new StepError(
      'HubSpot needs an email or objectId to associate the event',
      { code: 'missing-input' },
    );

  // 2. Contact upsert -- rule-level overrides destination-level
  let identifyError: StepError | undefined;
  const identifyMapping = mappingSettings.identify ?? settings.identify;
  if (identifyMapping !== undefined) {
    const resolved = await getMappingValue(event, identifyMapping, {
      collector,
    });
    const email = isObject(resolved) ? resolved.email : undefined;
    if (isObject(resolved) && isString(email) && email)
      identifyError = await applyIdentify(sdk, resolved, email, state, odd);
    else skipped(logger, event, 'identify', 'identify');
  }

  // 3. The event (unless silent: true)
  let request: HubSpotEventRequest | undefined;
  if (rule?.silent !== true) {
    const eventName = buildEventName(
      settings.eventNamePrefix,
      mappingSettings.eventName,
      isString(rule?.name) ? rule.name : event.name,
    );

    // Build properties: defaultProperties + mapped data + mapped properties
    const { data = {} } = mappedData(context, { object: true });
    const mapped =
      mappingSettings.properties === undefined
        ? undefined
        : await getMappingValue(event, mappingSettings.properties, {
            collector,
          });
    const properties: Record<string, string> = {
      ...settings.defaultProperties,
      ...toStringProperties(data, 'data', odd),
      ...(isObject(mapped) && toStringProperties(mapped, 'properties', odd)),
    };

    const names = Object.keys(properties).filter(
      (name) => !PROPERTY_NAME.test(name),
    );
    if (names.length)
      reportCause(
        collector,
        logger,
        { step, code: 'property-name' },
        'HubSpot property names take only a-z, 0-9 and _, up to 50 characters',
        { event: event.name, error: names.join(', ') },
        'warn',
      );

    request = {
      eventName,
      occurredAt: new Date(event.timestamp || Date.now()),
      properties,
    };

    // HubSpot drops a resent event by its uuid
    if (event.id) request.uuid = await toUuid(event.id);

    // Attach identity
    if (email) request.email = email;
    if (objectId) request.objectId = objectId;
  }

  if (odd.length)
    reportCause(
      collector,
      logger,
      { step, code: 'mapping' },
      'HubSpot takes only strings: mapped lists and objects are sent as text',
      { event: event.name, error: odd.join(', ') },
      'warn',
    );

  return { sdk, request, identifyError };
}

export const push: PushFn = async function (event, context) {
  const { sdk, request, identifyError } = await prepare(event, context);
  if (request)
    await call('HubSpot event send failed', () =>
      sdk.events.send.basicApi.send(request),
    );
  if (identifyError) throw identifyError;
};

/**
 * A flushed `config.batch` batch: each entry resolved in order (its contact
 * update included), the events sent through the batch API in chunks of 500.
 * A failed chunk fails its own entries, and an entry that cannot be resolved
 * or whose contact update is refused fails alone; the rest are delivered.
 * When every entry failed, the batch throws.
 */
export const pushBatch: PushBatchFn = async function (batch, context) {
  const failed: Destination.BatchFailure[] = [];
  const sends: Array<{
    index: number;
    request: HubSpotEventRequest;
    identifyError?: StepError;
  }> = [];
  let sdk: HubSpotClientMock | undefined;

  for (const [index, entry] of batch.entries.entries()) {
    try {
      const { request, identifyError, ...prepared } = await prepare(
        entry.event,
        {
          ...context,
          rule: entry.rule,
          data: entry.data,
          ingest: entry.ingest ?? context.ingest,
        },
      );
      sdk = prepared.sdk;
      if (request) sends.push({ index, request, identifyError });
      else if (identifyError) failed.push({ index, error: identifyError });
    } catch (error) {
      failed.push({ index, error });
    }
  }

  let sendError: unknown;
  for (let start = 0; sdk && start < sends.length; start += MAX_BATCH) {
    const chunk = sends.slice(start, start + MAX_BATCH);
    const client = sdk;
    try {
      await call('HubSpot batch send failed', () =>
        client.events.send.batchApi.send({
          inputs: chunk.map(({ request }) => request),
        }),
      );
      for (const { index, identifyError } of chunk)
        if (identifyError) failed.push({ index, error: identifyError });
    } catch (error) {
      sendError = sendError ?? error;
      for (const { index } of chunk) failed.push({ index, error });
    }
  }

  return batchOutcome(batch.entries.length, failed, sendError);
};

/** Settings as init resolved them, the required ones present. */
function isReady(
  settings: Partial<Settings> | undefined,
): settings is Settings {
  return Boolean(settings?.accessToken && settings.eventNamePrefix);
}

function resolveString(value: unknown): string | undefined {
  if (isString(value) && value.length > 0) return value;
  return undefined;
}

/** HubSpot takes a record id as a string, and stores hand it over as a number. */
function resolveId(value: unknown): string | undefined {
  return Number.isFinite(value) ? String(value) : resolveString(value);
}

function buildEventName(
  prefix: string,
  override: string | undefined,
  eventName: string,
): string {
  const name = override || eventName.toLowerCase().replace(/\s+/g, '_');
  return `${prefix}${name}`;
}

/** The event's uuid, the same on every resend: a digest of its id. */
async function toUuid(id: string): Promise<string> {
  const hex = await getHashServer(id, 32);
  const variant = (8 + (parseInt(hex[16], 16) % 4)).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20),
  ].join('-');
}

/**
 * Serialize all values to strings per HubSpot's API contract. A list or an
 * object is added to `odd` as `<key>.<name>`.
 */
function toStringProperties(
  data: Record<string, unknown>,
  key: string,
  odd: string[],
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(data)) {
    if (value !== undefined && value !== null) {
      if (isArray(value) || isObject(value)) odd.push(`${key}.${name}`);
      result[name] = String(value);
    }
  }
  return result;
}

function hashProperties(
  properties: Record<string, string> | undefined,
): string {
  if (!properties) return '';
  try {
    return JSON.stringify(properties);
  } catch {
    return '';
  }
}

/**
 * A configured mapping that resolved to nothing skips its call: a declared
 * skip, said once at DEBUG with the event and the mapping key, never the
 * value, so a wrong mapping path does not look like an event without data.
 * The contact update needs the identify mapping's email.
 */
function skipped(
  logger: Logger.Instance,
  event: WalkerOS.Event,
  call: string,
  key: string,
): void {
  logger.debug(`HubSpot skipped ${call}: ${key} resolved to nothing`, {
    event: event.name,
  });
}

/** Update the contact when its values changed; answers why HubSpot refused. */
async function applyIdentify(
  sdk: HubSpotClientMock,
  resolved: WalkerOS.AnyObject,
  identifyEmail: string,
  state: RuntimeState,
  odd: string[],
): Promise<StepError | undefined> {
  const rawProperties = isObject(resolved.properties)
    ? toStringProperties(resolved.properties, 'identify.properties', odd)
    : undefined;

  const propertiesHash = hashProperties(rawProperties);
  const last = state.lastIdentity || {};

  const emailChanged = identifyEmail !== last.email;
  const propertiesChanged = propertiesHash !== (last.propertiesHash ?? '');

  if (!emailChanged && !propertiesChanged) return;

  if (rawProperties)
    try {
      await sdk.crm.contacts.basicApi.update(
        identifyEmail,
        { properties: rawProperties },
        'email',
      );
    } catch (error) {
      return hubspotError('HubSpot contact update failed', error);
    }

  state.lastIdentity = {
    email: identifyEmail,
    propertiesHash,
  };
}
