jest.mock('posthog-node', () => ({ PostHog: class {} }));

import { startFlow } from '@walkeros/collector';
import type { Logger } from '@walkeros/core';
import { getEvent, Level } from '@walkeros/core';
import { destinationPostHog } from '..';
import type { Env } from '../types';

describe('posthog rule data', () => {
  it('reports a rule data that is not an object once and sends the event without it', async () => {
    const run = async (rule: object) => {
      const captures: unknown[] = [];
      const errors: Array<[string, unknown]> = [];
      const handler: Logger.Handler = (level, message, context) => {
        if (level === Level.ERROR) errors.push([message, context]);
      };
      const env: Env = {
        PostHog: class {
          on() {
            return () => undefined;
          }
          capture(message: unknown) {
            captures.push(message);
          }
          identify() {}
          groupIdentify() {}
          async flush() {}
          async shutdown() {}
          enable() {}
          disable() {}
        },
      };
      const { collector } = await startFlow({
        logger: { handler },
        destinations: {
          dest: {
            code: destinationPostHog,
            config: {
              settings: { apiKey: 'phc_test' },
              mapping: { product: { view: rule } },
              batch: undefined,
            },
            env,
          },
        },
      });
      await collector.push(getEvent('product view'));
      await collector.command('shutdown');
      return { captures, errors };
    };

    const plain = await run({});
    const bad = await run({ data: 'data.id' });

    expect(bad.captures).toEqual(plain.captures);
    expect(bad.captures).toHaveLength(1);
    expect(plain.errors).toEqual([]);
    expect(bad.errors).toHaveLength(1);
    expect(bad.errors[0][0]).toBe(
      'Mapped data is not an object and is not sent',
    );
    expect(bad.errors[0][1]).toMatchObject({ code: 'not-sent' });
  });
});
