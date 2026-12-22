import type {
  PushFn,
  Settings,
  RuntimeState,
  KlaviyoEventsApiMock,
  KlaviyoProfilesApiMock,
} from './types';
import {
  getMappingValue,
  isObject,
  mappedData,
  isString,
  isNumber,
  reportCause,
  stepId,
  StepError,
} from '@walkeros/core';

/** How many profiles the identify check remembers; the oldest leaves. */
const MAX_IDENTITIES = 1000;

/** The profile attributes the SDK sends; it leaves out any other name. */
const PROFILE_ATTRIBUTES = [
  'email',
  'phoneNumber',
  'externalId',
  'kx',
  'firstName',
  'lastName',
  'organization',
  'locale',
  'title',
  'image',
  'location',
  'properties',
];

/**
 * One call to the SDK, awaited. A failure becomes a StepError with a fixed
 * message: the SDK's own error stays on `cause`, never in the message.
 */
async function sdk(
  message: string,
  call: () => Promise<unknown>,
): Promise<void> {
  try {
    await call();
  } catch (error) {
    throw new StepError(message, {
      code: 'transport',
      status: statusOf(error),
      cause: error,
    });
  }
}

/** The HTTP status of a failed request (an Axios error), when it has one. */
function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('response' in error))
    return undefined;
  const { response } = error;
  if (typeof response !== 'object' || response === null) return undefined;
  return 'status' in response && typeof response.status === 'number'
    ? response.status
    : undefined;
}

export const push: PushFn = async function (
  event,
  { config, rule, data, collector, env, logger, id },
) {
  const settings = config.settings!;

  // Resolve SDK instances: prefer env mocks (testing), fall back to real
  const envTyped = env as
    | {
        eventsApi?: KlaviyoEventsApiMock;
        profilesApi?: KlaviyoProfilesApiMock;
      }
    | undefined;
  const eventsApi = envTyped?.eventsApi || settings._eventsApi;
  const profilesApi = envTyped?.profilesApi || settings._profilesApi;

  if (!eventsApi || !profilesApi)
    throw new StepError('Klaviyo API instances not initialized', {
      code: 'not-ready',
    });

  const state: RuntimeState = settings._state || {};
  const mappingSettings = rule?.settings || {};
  const timestamp = new Date(event.timestamp || Date.now());
  const step = stepId('destination', id);

  // 1. Resolve identity from event
  const email = settings.email
    ? resolveId(await getMappingValue(event, settings.email, { collector }))
    : undefined;
  const externalId = settings.externalId
    ? resolveId(
        await getMappingValue(event, settings.externalId, { collector }),
      )
    : undefined;
  const phoneNumber = settings.phoneNumber
    ? resolveId(
        await getMappingValue(event, settings.phoneNumber, { collector }),
      )
    : undefined;

  if (!email && !externalId && !phoneNumber)
    throw new StepError('Klaviyo requires at least one profile identifier', {
      code: 'missing-input',
    });

  // Build profile identifier object
  const profileIdentifiers: Record<string, string> = {};
  if (email) profileIdentifiers.email = email;
  if (externalId) profileIdentifiers.externalId = externalId;
  if (phoneNumber) profileIdentifiers.phoneNumber = phoneNumber;

  // 2. Identify -- rule-level overrides destination-level
  const identifyMapping = mappingSettings.identify ?? settings.identify;
  if (identifyMapping !== undefined) {
    const resolved = await getMappingValue(event, identifyMapping, {
      collector,
    });
    if (isObject(resolved)) {
      const leftOut = await applyIdentify(
        profilesApi,
        resolved,
        profileIdentifiers,
        state,
      );
      if (leftOut.length)
        reportCause(
          collector,
          logger,
          { step, code: 'not-sent' },
          'Klaviyo has no such profile attributes and they are left out: map them under properties',
          { event: event.name, error: leftOut.join(', ') },
        );
    }
  }

  // 3. Track event (unless silent: true)
  if (rule?.silent !== true) {
    const eventName = isString(rule?.name) ? rule.name : event.name;
    const properties = {
      ...mappedData(
        { config, rule, data, collector, logger, id },
        { object: true },
      ).data,
    };

    // Handle revenue value.
    //
    // Klaviyo reads revenue from the event's `value` / `valueCurrency`
    // attributes (serialized by klaviyo-api as `value` / `value_currency`),
    // NOT from `properties`. A number nested in `properties` is stored as a
    // segmentable custom property and is ignored by revenue reporting, so
    // emitting `valueCurrency` without a sibling `value` denominates nothing.
    let value: unknown;
    let valueCurrency: unknown;
    if (mappingSettings.value !== undefined) {
      const odd: string[] = [];
      value = await getMappingValue(event, mappingSettings.value, {
        collector,
      });
      if (!Number.isFinite(value)) odd.push('value');

      if (value !== undefined) {
        valueCurrency = settings.currency;
        if (mappingSettings.currency !== undefined) {
          const currency = await getMappingValue(
            event,
            mappingSettings.currency,
            { collector },
          );
          valueCurrency = currency || settings.currency;
          if (!resolveString(valueCurrency)) odd.push('currency');
        }
      }

      if (odd.length)
        reportCause(
          collector,
          logger,
          { step, code: 'mapping' },
          'Klaviyo got a mapped value or currency that is missing or not of its documented type',
          { event: event.name, error: odd.join(', ') },
          'warn',
        );
    }

    // Klaviyo's dedup key. Repeats of the same uniqueId for one profile and
    // metric keep only the first event, which is what lets the same order
    // arrive from several producers (browser, import, a second server)
    // without being counted twice. The walkerOS event id stands in where
    // nothing is mapped or found: without one Klaviyo falls back to its
    // time-to-the-second window.
    const uniqueIdMapping = mappingSettings.uniqueId ?? settings.uniqueId;
    const uniqueId =
      resolveId(await getMappingValue(event, uniqueIdMapping, { collector })) ??
      event.id;

    const eventBody: Record<string, unknown> = {
      data: {
        type: 'event',
        attributes: {
          profile: {
            data: {
              type: 'profile',
              attributes: { ...profileIdentifiers },
            },
          },
          metric: {
            data: {
              type: 'metric',
              attributes: { name: eventName },
            },
          },
          properties,
          time: timestamp.toISOString(),
          ...(value !== undefined ? { value } : {}),
          ...(valueCurrency ? { valueCurrency } : {}),
          ...(uniqueId ? { uniqueId } : {}),
        },
      },
    };

    await sdk('Klaviyo createEvent failed', () =>
      eventsApi.createEvent(eventBody),
    );
  }

  settings._state = state;
};

function resolveString(value: unknown): string | undefined {
  if (isString(value) && value.length > 0) return value;
  return undefined;
}

/**
 * Resolve an identifier that Klaviyo types as a string. Customer and order ids
 * are commonly numeric, and dropping one would lose the person or silently
 * return Klaviyo to its time-to-the-second dedup fallback, so coerce finite
 * numbers rather than rejecting them.
 */
function resolveId(value: unknown): string | undefined {
  if (isNumber(value) && Number.isFinite(value)) return String(value);
  return resolveString(value);
}

function hashTraits(traits: Record<string, unknown> | undefined): string {
  if (!traits) return '';
  try {
    return JSON.stringify(traits);
  } catch {
    return '';
  }
}

/**
 * Upsert the profile, unless its last upsert carried the same attributes.
 * Answers the mapped keys Klaviyo has no attribute for.
 */
async function applyIdentify(
  profilesApi: KlaviyoProfilesApiMock,
  resolved: Record<string, unknown>,
  profileIdentifiers: Record<string, string>,
  state: RuntimeState,
): Promise<string[]> {
  const leftOut: string[] = [];
  const identities = (state.identities ??= new Map());
  const identity = JSON.stringify(profileIdentifiers);
  const traitsHash = hashTraits(resolved);

  if (identities.get(identity) === traitsHash) return leftOut;

  // Build profile attributes from resolved mapping
  const attributes: Record<string, unknown> = {
    ...profileIdentifiers,
  };

  for (const [name, value] of Object.entries(resolved)) {
    if (value === undefined) continue;
    if (PROFILE_ATTRIBUTES.includes(name)) attributes[name] = value;
    else leftOut.push(`identify.${name}`);
  }

  const body: Record<string, unknown> = {
    data: {
      type: 'profile',
      attributes,
    },
  };

  await sdk('Klaviyo createOrUpdateProfile failed', () =>
    profilesApi.createOrUpdateProfile(body),
  );

  identities.delete(identity);
  identities.set(identity, traitsHash);
  const [oldest] = identities.keys();
  if (identities.size > MAX_IDENTITIES) identities.delete(oldest);
  return leftOut;
}
