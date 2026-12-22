import type { MixpanelCallback, MixpanelClient, PushFn } from './types';
import {
  getMappingValue,
  isArray,
  isNumber,
  isObject,
  mappedData,
  isString,
  isThenable,
  reportCause,
  stepId,
  StepError,
} from '@walkeros/core';

type PeopleObjectOp =
  | 'set'
  | 'set_once'
  | 'increment'
  | 'append'
  | 'union'
  | 'remove';

const PEOPLE_OBJECT_OPS: PeopleObjectOp[] = [
  'set',
  'set_once',
  'increment',
  'append',
  'union',
  'remove',
];

type GroupObjectOp = 'set' | 'set_once' | 'union' | 'remove';

const GROUP_OBJECT_OPS: GroupObjectOp[] = [
  'set',
  'set_once',
  'union',
  'remove',
];

/**
 * A failed SDK call as the push reports it. The SDK's own error stays on
 * `cause`, never in the message.
 */
export function failure(error: unknown, thrown: boolean): StepError {
  // The SDK throws only before it sends: the request cannot be built.
  if (thrown)
    return new StepError('Mixpanel could not build the request', {
      code: 'config',
      retryable: false,
      cause: error,
    });
  // No status reaches the callback: this prefix marks Mixpanel's own answer.
  if (
    error instanceof Error &&
    error.message.startsWith('Mixpanel Server Error')
  )
    return new StepError('Mixpanel refused the request', {
      code: 'transport',
      retryable: false,
      cause: error,
    });
  return new StepError('Mixpanel request failed', {
    code: 'transport',
    cause: error,
  });
}

/**
 * Wraps a Mixpanel SDK callback-based call in a Promise.
 */
function wrapCallback(fn: (cb: MixpanelCallback) => unknown): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const fail = (error: unknown) => reject(failure(error, false));
    try {
      const answer = fn((err) => (err ? fail(err) : resolve()));
      // An injected client may answer with a promise instead of the callback.
      if (isThenable(answer)) answer.then(() => resolve(), fail);
    } catch (error) {
      reject(failure(error, true));
    }
  });
}

const scalar = (value: unknown) => isString(value) || isNumber(value);

/**
 * The first field of a union or remove bag the SDK would not send: it returns
 * without calling back on such a value, or drops it.
 */
export function profileCheck(
  op: 'union' | 'remove',
  bag: Record<string, unknown>,
  prefix: string,
): string | undefined {
  for (const [key, value] of Object.entries(bag)) {
    const takes =
      scalar(value) ||
      (op === 'union' &&
        isArray(value) &&
        value.length > 0 &&
        value.every(scalar));
    if (!takes) return `${prefix}.${op}.${key}`;
  }
}

/** Fails the event before anything is sent when a profile value would hang. */
function checkProfile(resolved: unknown, prefix: string): void {
  if (!isObject(resolved)) return;
  for (const op of ['union', 'remove'] as const) {
    const bag = resolved[op];
    const field = isObject(bag) ? profileCheck(op, bag, prefix) : undefined;
    if (field)
      throw new StepError(`Mixpanel cannot send ${field}`, {
        code: 'missing-input',
      });
  }
}

/**
 * A mapped id as resolved: undefined and '' resolve nothing; a value of
 * another type than string is sent as is and its field named in `odd`.
 */
function mappedId(value: unknown, field: string, odd: string[]): unknown {
  if (value === undefined || value === '') return undefined;
  if (!isString(value)) odd.push(field);
  return value;
}

/**
 * Apply people operations to the Mixpanel client.
 * All people methods require distinct_id as the first argument.
 */
async function applyPeople(
  client: MixpanelClient,
  distinctId: unknown,
  resolved: Record<string, unknown>,
): Promise<void> {
  const promises: Promise<void>[] = [];

  for (const op of PEOPLE_OBJECT_OPS) {
    const bag = resolved[op];
    if (!isObject(bag) || Object.keys(bag).length === 0) continue;
    promises.push(wrapCallback((cb) => client.people[op](distinctId, bag, cb)));
  }

  // Handle unset - string or string[]
  const unsetVal = resolved.unset;
  if (unsetVal !== undefined) {
    if (isString(unsetVal)) {
      promises.push(
        wrapCallback((cb) => client.people.unset(distinctId, unsetVal, cb)),
      );
    } else if (isArray(unsetVal)) {
      const names = (unsetVal as unknown[]).filter((v): v is string =>
        isString(v),
      );
      if (names.length > 0) {
        promises.push(
          wrapCallback((cb) => client.people.unset(distinctId, names, cb)),
        );
      }
    }
  }

  // Handle delete_user
  if (resolved.delete_user === true) {
    promises.push(
      wrapCallback((cb) => client.people.delete_user(distinctId, cb)),
    );
  }

  await Promise.all(promises);
}

/**
 * Apply group profile operations to the Mixpanel client.
 */
async function applyGroupProfile(
  client: MixpanelClient,
  key: unknown,
  id: unknown,
  resolved: Record<string, unknown>,
): Promise<void> {
  const promises: Promise<void>[] = [];

  for (const op of GROUP_OBJECT_OPS) {
    const bag = resolved[op];
    if (!isObject(bag) || Object.keys(bag).length === 0) continue;
    promises.push(wrapCallback((cb) => client.groups[op](key, id, bag, cb)));
  }

  // Handle unset
  const unsetVal = resolved.unset;
  if (unsetVal !== undefined) {
    if (isString(unsetVal)) {
      promises.push(
        wrapCallback((cb) => client.groups.unset(key, id, unsetVal, cb)),
      );
    } else if (isArray(unsetVal)) {
      const names = (unsetVal as unknown[]).filter((v): v is string =>
        isString(v),
      );
      if (names.length > 0) {
        promises.push(
          wrapCallback((cb) => client.groups.unset(key, id, names, cb)),
        );
      }
    }
  }

  // Handle delete
  if (resolved.delete === true) {
    promises.push(
      wrapCallback((cb) => client.groups.delete_group(key, id, cb)),
    );
  }

  await Promise.all(promises);
}

/** An id as Mixpanel takes it: text, and a number as its text. */
const textOf = (value: unknown): string =>
  Number.isFinite(value) ? String(value) : isString(value) ? value : '';

export const push: PushFn = async function (
  event,
  { config, rule, data, collector, logger, id },
) {
  const settings = config.settings!;
  const client = settings.client;
  if (!client)
    throw new StepError('Mixpanel client not initialized', {
      code: 'not-ready',
    });

  const mappingSettings = rule?.settings || {};
  // Mapped ids of another type than string: sent as resolved, named once.
  const odd: string[] = [];

  // 1. Resolve identity - rule-level override wins over destination-level.
  const identifyMapping = mappingSettings.identify ?? settings.identify;
  let distinctId: unknown;
  let alias: unknown;

  if (identifyMapping !== undefined) {
    const resolved = await getMappingValue(event, identifyMapping, {
      collector,
    });
    if (isObject(resolved)) {
      distinctId = mappedId(resolved.distinctId, 'distinctId', odd);
      alias = mappedId(resolved.alias, 'alias', odd);
    }
  }

  // 2. People and group profile values, checked before anything is sent.
  const people =
    mappingSettings.people !== undefined && distinctId !== undefined
      ? await getMappingValue(event, mappingSettings.people, { collector })
      : undefined;
  const groupProfile =
    mappingSettings.groupProfile !== undefined
      ? await getMappingValue(event, mappingSettings.groupProfile, {
          collector,
        })
      : undefined;
  const profileKey = isObject(groupProfile)
    ? mappedId(groupProfile.key, 'groupProfile.key', odd)
    : undefined;
  const profileId = isObject(groupProfile)
    ? mappedId(groupProfile.id, 'groupProfile.id', odd)
    : undefined;
  checkProfile(people, 'people');
  if (profileKey !== undefined && profileId !== undefined)
    checkProfile(groupProfile, 'groupProfile');

  // 3. Group - attach group keys to event properties
  let groupProps: Record<string, unknown> = {};
  const groupMapping = mappingSettings.group ?? settings.group;
  if (groupMapping !== undefined) {
    const resolved = await getMappingValue(event, groupMapping, { collector });
    if (isObject(resolved)) {
      const gKey = mappedId(resolved.key, 'group.key', odd);
      const gId = mappedId(resolved.id, 'group.id', odd);
      if (gKey !== undefined && gId !== undefined)
        groupProps = { [String(gKey)]: gId };
    }
  }

  if (odd.length)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'mapping' },
      'Mixpanel got mapped values outside its documented type',
      { event: event.name, error: odd.join(', ') },
      'warn',
    );

  // 4. Alias - fire before people/track (legacy identity merge)
  if (distinctId !== undefined && alias !== undefined) {
    await wrapCallback((cb) => client.alias(distinctId, alias, cb));
  }

  // 5. People operations - require distinct_id
  if (mappingSettings.people !== undefined) {
    if (distinctId !== undefined && isObject(people)) {
      await applyPeople(client, distinctId, people);
    } else {
      // Nothing to address: a deliberate skip, named by its mapping key.
      logger.debug('Mixpanel skipped people: identify resolved to nothing', {
        event: event.name,
        mappingKey: distinctId !== undefined ? 'people' : 'identify',
      });
    }
  }

  // 6. Group profile operations
  if (isObject(groupProfile)) {
    // A group profile without key and id has nothing to address: the event
    // still goes out, and the skip is a deliberate decision (DEBUG).
    if (profileKey !== undefined && profileId !== undefined)
      await applyGroupProfile(client, profileKey, profileId, groupProfile);
    else
      logger.debug(
        'Mixpanel skipped groupProfile: groupProfile resolved to nothing',
        { event: event.name, mappingKey: 'groupProfile' },
      );
  }

  // 7. Track/Import - unless the rule opts out via silent
  if (rule?.silent !== true) {
    const eventName = isString(rule?.name) ? rule.name : event.name;
    const useImport = settings.useImport || mappingSettings.useImport;
    // Mixpanel deduplicates on $insert_id and time, so a resent event matches.
    const properties: Record<string, unknown> = { $insert_id: event.id };
    if (!useImport) properties.time = event.timestamp;

    // Without identify, Mixpanel's Simplified ID Merge derives distinct_id
    // from the walkerOS ids.
    if (identifyMapping === undefined) {
      const device = textOf(event.user?.device);
      const id = textOf(event.user?.id);
      if (device) properties.$device_id = device;
      if (id) properties.$user_id = id;
    }

    // Without any id, '' keeps Mixpanel from building one from the server IP.
    if (distinctId !== undefined) properties.distinct_id = distinctId;
    else if (!properties.$device_id && !properties.$user_id)
      properties.distinct_id = '';

    // Add group properties
    Object.assign(properties, groupProps);

    // Add mapped data (from collector/rule resolution)
    Object.assign(
      properties,
      mappedData(
        { config, rule, data, collector, logger, id },
        { object: true },
      ).data,
    );

    if (useImport) {
      const timestamp = event.timestamp || Date.now();
      await wrapCallback((cb) =>
        client.import(eventName, timestamp, properties, cb),
      );
    } else {
      await wrapCallback((cb) => client.track(eventName, properties, cb));
    }
  }
};
