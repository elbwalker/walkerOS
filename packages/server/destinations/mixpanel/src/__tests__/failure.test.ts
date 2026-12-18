import { startFlow } from '@walkeros/collector';
import type { Mapping, WalkerOS } from '@walkeros/core';
import { createEvent, Level } from '@walkeros/core';
import { destinationMixpanel } from '..';
import type { MixpanelCallback, MixpanelClient, Settings } from '../types';
import type { Mapping as MixpanelMapping } from '../types';

type Track = MixpanelClient['track'];

const scalar = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number';

/**
 * A client that records its calls and answers through the callback. Like the
 * SDK, people.remove and people.union return without calling back for a value
 * they cannot send.
 */
function client(calls: unknown[][], track: Track): MixpanelClient {
  const call =
    (name: string) =>
    (...args: unknown[]) => {
      const callback = args.pop();
      calls.push([name, ...args]);
      if (typeof callback === 'function') callback(undefined);
    };
  const refusing =
    (name: string, takes: (value: unknown) => boolean) =>
    (id: unknown, data: Record<string, unknown>, cb?: MixpanelCallback) => {
      if (!Object.values(data).every(takes)) return;
      calls.push([name, id, data]);
      cb?.(undefined);
    };
  return {
    track,
    import: call('import'),
    alias: call('alias'),
    people: {
      set: call('people.set'),
      set_once: call('people.set_once'),
      increment: call('people.increment'),
      append: call('people.append'),
      union: refusing(
        'people.union',
        (value) =>
          scalar(value) ||
          (Array.isArray(value) && value.length > 0 && value.every(scalar)),
      ),
      remove: refusing('people.remove', scalar),
      unset: call('people.unset'),
      delete_user: call('people.delete_user'),
    },
    groups: {
      set: call('groups.set'),
      set_once: call('groups.set_once'),
      union: call('groups.union'),
      remove: call('groups.remove'),
      unset: call('groups.unset'),
      delete_group: call('groups.delete_group'),
    },
  };
}

async function run(
  settings: Partial<Settings>,
  data: WalkerOS.Properties,
  options: { rule?: Mapping.Rule<MixpanelMapping>; track?: Track } = {},
) {
  const calls: unknown[][] = [];
  const warnings: Array<[string, unknown]> = [];
  const track: Track =
    options.track ??
    ((name, properties, cb) => {
      calls.push(['track', name, properties]);
      cb?.(undefined);
    });
  const { collector } = await startFlow({
    logger: {
      level: 'WARN',
      handler: (level, message, context) => {
        if (level === Level.WARN) warnings.push([message, context]);
      },
    },
    destinations: {
      mixpanel: {
        code: destinationMixpanel,
        config: {
          settings: { apiKey: 'token', ...settings },
          mapping: options.rule ? { page: { view: options.rule } } : undefined,
        },
        env: { Mixpanel: { init: () => client(calls, track) } },
      },
    },
  });
  const result = await collector.push(
    createEvent({ name: 'page view', user: { id: 'us3r' }, data }),
  );
  await collector.command('shutdown');
  return { result, calls, warnings };
}

describe('mixpanel ids as mapped', () => {
  it.each<[string, Partial<Settings>, WalkerOS.Properties, object, string]>([
    [
      'a numeric distinctId',
      { identify: { map: { distinctId: 'data.uid' } } },
      { uid: 123 },
      { distinct_id: 123 },
      'distinctId',
    ],
    [
      'a numeric group id',
      { group: { map: { key: { value: 'company_id' }, id: 'data.gid' } } },
      { gid: 9 },
      { company_id: 9 },
      'group.id',
    ],
  ])(
    'sends %s as mapped with one WARN',
    async (_name, settings, data, sent, field) => {
      const { calls, warnings } = await run(settings, data);

      expect(calls).toEqual([
        ['track', 'page view', expect.objectContaining(sent)],
      ]);
      expect(warnings).toEqual([
        [
          expect.stringContaining(
            'Mixpanel got mapped values outside its documented type',
          ),
          expect.objectContaining({
            code: 'mapping',
            event: 'page view',
            error: field,
          }),
        ],
      ]);
    },
  );
});

describe('mixpanel people remove and union', () => {
  const rule: Mapping.Rule<MixpanelMapping> = {
    silent: true,
    settings: {
      identify: { map: { distinctId: 'user.id' } },
      people: {
        map: {
          remove: { map: { tags: 'data.tags' } },
          union: { map: { seen: 'data.seen' } },
        },
      },
    },
  };

  it('sends values the SDK takes', async () => {
    const { result, calls } = await run(
      {},
      { tags: 'trial', seen: ['a', 1] },
      { rule },
    );

    expect(result.ok).toBe(true);
    expect(calls).toEqual([
      ['people.union', 'us3r', { seen: ['a', 1] }],
      ['people.remove', 'us3r', { tags: 'trial' }],
    ]);
  });

  it('fails a value the SDK never answers before any call', async () => {
    const { result, calls } = await run({}, { tags: ['a'] }, { rule });

    expect(result.failed?.mixpanel?.reason).toMatchObject({
      code: 'missing-input',
      retryable: false,
      message: 'Mixpanel cannot send people.remove.tags',
    });
    expect(calls).toEqual([]);
  });
});

describe('mixpanel request failures', () => {
  const reset = Object.assign(new Error('read ECONNRESET'), {
    code: 'ECONNRESET',
  });

  it.each<[string, Track, object]>([
    [
      'a refusal Mixpanel answers',
      (_name, _properties, cb) =>
        cb?.(new Error('Mixpanel Server Error: refused')),
      {
        code: 'transport',
        retryable: false,
        message: 'Mixpanel refused the request',
      },
    ],
    [
      'a connection reset',
      (_name, _properties, cb) => cb?.(reset),
      { code: 'transport', retryable: true },
    ],
    [
      'a request the SDK cannot build',
      () => {
        throw new Error('Must use HTTPS if authenticating with API Secret');
      },
      { code: 'config', retryable: false },
    ],
  ])('reports %s', async (_name, track, reason) => {
    const { result } = await run({}, {}, { track });

    expect(result.failed?.mixpanel?.reason).toMatchObject(reason);
  });
});
