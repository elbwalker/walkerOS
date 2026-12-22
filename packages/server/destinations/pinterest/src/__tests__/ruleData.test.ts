import { startFlow } from '@walkeros/collector';
import type { Logger, Mapping } from '@walkeros/core';
import { clone, getEvent, Level } from '@walkeros/core';
import { destinationPinterest } from '..';
import { examples } from '../dev';

/** The env with every function recording its call, then calling through. */
function record<T extends object>(env: T, calls: unknown[][], path = ''): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(env)) {
    const at = path + key;
    if (typeof value === 'function')
      out[key] = (...args: unknown[]) => {
        calls.push([at, ...args.filter((a) => typeof a !== 'function')]);
        return value(...args);
      };
    else if (value && typeof value === 'object')
      out[key] = record(value, calls, at + '.');
    else out[key] = value;
  }
  return out as T;
}

describe('pinterest rule data', () => {
  const run = async (rule: object, data?: Mapping.Value) => {
    const calls: unknown[][] = [];
    const errors: Array<[string, unknown]> = [];
    const handler: Logger.Handler = (level, message, context) => {
      if (level === Level.ERROR) errors.push([message, context]);
    };
    const { collector } = await startFlow({
      logger: { handler },
      destinations: {
        dest: {
          code: destinationPinterest,
          config: {
            settings: examples.minimal.settings,
            data,
            mapping: { product: { view: rule } },
            batch: undefined,
          },
          env: record(clone(examples.env.push), calls),
        },
      },
    });
    await collector.push(getEvent('product view'));
    await collector.command('shutdown');
    return { calls, errors };
  };

  it("keeps a user_data key config.data maps out when the rule's remove names it", async () => {
    const data = {
      map: { user_data: { map: { em: { value: 'person@example.com' } } } },
    };
    const userData = async (rule: object) => {
      const { calls } = await run(rule, data);
      return JSON.parse(calls[0][2] as string).data[0].user_data;
    };

    expect(await userData({})).toHaveProperty('em');
    expect(await userData({ remove: ['user_data.em'] })).not.toHaveProperty(
      'em',
    );
  });

  it('reports a rule data that is not an object once and sends the event without it', async () => {
    const plain = await run({});
    const bad = await run({ data: 'data.id' });

    expect(bad.calls).toEqual(plain.calls);
    expect(bad.calls.length).toBeGreaterThan(0);
    expect(plain.errors).toEqual([]);
    expect(bad.errors).toHaveLength(1);
    expect(bad.errors[0][0]).toBe(
      'Mapped data is not an object and is not sent',
    );
    expect(bad.errors[0][1]).toMatchObject({ code: 'not-sent' });
  });
});
