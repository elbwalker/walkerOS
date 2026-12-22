jest.mock('posthog-node', () => ({ PostHog: class {} }));

import { startFlow } from '@walkeros/collector';
import type { WalkerOS } from '@walkeros/core';
import { createEvent, getEvent, Level } from '@walkeros/core';
import { destinationPostHog } from '..';
import type { Env } from '../types';

interface Failing {
  /** Captures the client refuses to queue (an invalid call). */
  capture?: (distinctId: unknown) => boolean;
  /** Fails every flush the way posthog-node does. */
  flush?: boolean;
}

/**
 * A client that fails the way posthog-node does: a failed request is an
 * `error` event plus a rejected flush.
 */
function failingEnv(failing: Failing): Env {
  return {
    PostHog: class {
      private listeners: Array<(error: unknown) => void> = [];
      on(_event: 'error', listener: (error: unknown) => void) {
        this.listeners.push(listener);
        return () => {
          this.listeners = this.listeners.filter((l) => l !== listener);
        };
      }
      capture({ distinctId }: { distinctId?: unknown }) {
        if (failing.capture?.(distinctId))
          throw new Error('The capture call was refused');
      }
      identify() {}
      groupIdentify() {}
      async flush() {
        if (!failing.flush) return;
        const error = new Error('HTTP error while fetching PostHog: 503');
        for (const listener of this.listeners) listener(error);
        throw error;
      }
      async shutdown() {}
    },
  };
}

it('takes a numeric user id as the distinct id, as text', async () => {
  const ids: unknown[] = [];
  const { collector } = await startFlow({
    destinations: {
      posthog: {
        code: destinationPostHog,
        config: { settings: { apiKey: 'phc_test' }, batch: undefined },
        env: failingEnv({
          capture: (distinctId) => {
            ids.push(distinctId);
            return false;
          },
        }),
      },
    },
  });

  // As tagging casts it: data-elbuser="id:12345"
  const user = JSON.parse('{"id":12345,"session":"s3ss10n"}');
  await collector.push(getEvent('page view', { user }));

  expect(ids).toEqual(['12345']);
});

describe('posthog send failures', () => {
  it('fails a single push (batching off) when its flush fails', async () => {
    const { collector } = await startFlow({
      logger: { level: 'ERROR', handler: () => undefined },
      destinations: {
        posthog: {
          code: destinationPostHog,
          config: { settings: { apiKey: 'phc_test' }, batch: undefined },
          env: failingEnv({ flush: true }),
        },
      },
    });

    const result = await collector.push(getEvent('page view'));

    expect(result.ok).toBe(false);
    expect(result.failed?.posthog?.reason).toMatchObject({
      code: 'transport',
      message: 'PostHog send failed',
    });
    expect(collector.status.destinations.posthog.failed).toBe(1);
    expect(collector.destinations.posthog.dlq).toHaveLength(1);

    await collector.command('shutdown');
  });

  it('gives each entry of a batch its own outcome', async () => {
    const { collector } = await startFlow({
      logger: { level: 'ERROR', handler: () => undefined },
      destinations: {
        posthog: {
          code: destinationPostHog,
          config: { settings: { apiKey: 'phc_test' } },
          env: failingEnv({ capture: (distinctId) => distinctId === 'bad' }),
        },
      },
    });

    for (const id of ['a', 'bad', 'b'])
      await collector.push(createEvent({ name: 'page view', user: { id } }));
    await collector.command('flush');

    const status = collector.status.destinations.posthog;
    expect(status.count).toBe(2);
    expect(status.failed).toBe(1);
    expect(collector.destinations.posthog.dlq).toEqual([
      [
        expect.objectContaining({ user: { id: 'bad' } }),
        expect.objectContaining({ code: 'missing-input', retryable: false }),
      ],
    ]);

    await collector.command('shutdown');
  });

  it('fails the whole batch when its flush fails', async () => {
    const { collector } = await startFlow({
      logger: { level: 'ERROR', handler: () => undefined },
      destinations: {
        posthog: {
          code: destinationPostHog,
          config: { settings: { apiKey: 'phc_test' } },
          env: failingEnv({ flush: true }),
        },
      },
    });

    for (const id of ['a', 'b', 'c'])
      await collector.push(createEvent({ name: 'page view', user: { id } }));
    await collector.command('flush');

    const status = collector.status.destinations.posthog;
    expect(status.count).toBe(0);
    expect(status.failed).toBe(3);
    expect(collector.destinations.posthog.dlq).toHaveLength(3);

    await collector.command('shutdown');
  });

  it('says at DEBUG which mapping a declared skip found nothing for', async () => {
    const lines: Array<[string, unknown]> = [];
    const { collector } = await startFlow({
      logger: {
        level: 'DEBUG',
        handler: (_level, message, context) => lines.push([message, context]),
      },
      destinations: {
        posthog: {
          code: destinationPostHog,
          config: {
            settings: { apiKey: 'phc_test' },
            batch: undefined,
            mapping: {
              company: {
                update: {
                  silent: true,
                  settings: {
                    group: {
                      map: {
                        type: { value: 'company' },
                        key: 'data.company_id',
                      },
                    },
                  },
                },
              },
            },
          },
          env: failingEnv({}),
        },
      },
    });

    await collector.push(
      createEvent({ name: 'company update', user: { id: 'us3r' }, data: {} }),
    );

    expect(
      lines.filter(([message]) => message.includes('resolved to nothing')),
    ).toEqual([
      [
        'PostHog skipped group: group resolved to nothing',
        expect.objectContaining({ event: 'company update' }),
      ],
    ]);

    await collector.command('shutdown');
  });

  it.each<
    [string, Record<string, unknown>, WalkerOS.Properties, object, string]
  >([
    [
      'a numeric distinctId',
      { identify: { map: { distinctId: 'data.uid' } } },
      { uid: 123 },
      { distinctId: 123 },
      'distinctId',
    ],
    [
      'a numeric group type',
      { group: { map: { type: 'data.t', key: { value: 'k1' } } } },
      { t: 7 },
      { groups: { 7: 'k1' } },
      'group.type',
    ],
  ])(
    'sends %s as mapped with one WARN',
    async (_name, settings, data, sent, field) => {
      const captures: unknown[] = [];
      const warnings: Array<[string, unknown]> = [];
      const { collector } = await startFlow({
        logger: {
          level: 'WARN',
          handler: (level, message, context) => {
            if (level === Level.WARN) warnings.push([message, context]);
          },
        },
        destinations: {
          posthog: {
            code: destinationPostHog,
            config: {
              settings: { apiKey: 'phc_test', ...settings },
              batch: undefined,
            },
            env: {
              PostHog: class {
                capture(message: unknown) {
                  captures.push(message);
                }
                identify() {}
                groupIdentify() {}
                async flush() {}
                async shutdown() {}
              },
            },
          },
        },
      });

      await collector.push(createEvent({ name: 'page view', data }));

      expect(captures).toEqual([expect.objectContaining(sent)]);
      expect(warnings).toEqual([
        [
          expect.stringContaining(
            'PostHog got mapped values outside its documented type',
          ),
          expect.objectContaining({
            code: 'mapping',
            event: 'page view',
            error: field,
          }),
        ],
      ]);

      await collector.command('shutdown');
    },
  );
});
