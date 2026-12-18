/**
 * LinkedIn destination — step examples runner.
 *
 * Every fixture in `examples.step` is a test case. The runner installs a
 * spy as `env.window.lintrk`, pushes the example event through a real
 * walkerOS collector, then asserts the recorded lintrk calls match the
 * example's `out` array.
 *
 * The LinkedIn destination has no npm SDK to stub — unlike clarity's
 * `jest.mock('@microsoft/clarity', ...)` — so no module-level mock is
 * needed. We drive everything through `env.window.lintrk`.
 */

import type {
  Logger,
  WalkerOS,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { clone, getEvent, isObject, isString, Level } from '@walkeros/core';
import { applyExample } from '@walkeros/core/dev';
import { destinationLinkedIn } from '..';
import { examples } from '../dev';
import type { Env, Lintrk, Settings } from '../types';

type CallRecord = [string, ...unknown[]];

function isConsent(value: unknown): value is WalkerOS.Consent {
  return (
    isObject(value) &&
    Object.values(value).every((granted) => typeof granted === 'boolean')
  );
}

function isEvent(value: unknown): value is WalkerOS.Event {
  return (
    isObject(value) &&
    isString(value.name) &&
    isString(value.entity) &&
    isString(value.action)
  );
}

function isRule(value: unknown): value is WalkerOSMapping.Rule {
  return isObject(value);
}

/**
 * Install a spy on env.window.lintrk. The spy records every call prefixed
 * with its simulation path `window.lintrk` so assertions can compare
 * directly against example `out` shapes.
 */
function spyEnv(env: Env): {
  env: Env;
  collected: () => CallRecord[];
} {
  const calls: CallRecord[] = [];
  const lintrk: Lintrk = Object.assign(
    (action: string, data: unknown) => {
      calls.push(['window.lintrk', action, data]);
    },
    { q: [] },
  );
  env.window.lintrk = lintrk;
  return { env, collected: () => calls };
}

describe('linkedin destination — step examples', () => {
  it.each<[string, WalkerOS.PropertyType, Record<string, unknown>]>([
    ['value', '12,50', { conversion_value: '12,50' }],
    ['currency', 978, { conversion_currency: 978 }],
    ['eventId', 7, { event_id: 7 }],
  ])(
    'sends a mapped %s past its documented type as mapped, with one WARN',
    async (key, value, sent) => {
      const warnings: unknown[] = [];
      const handler: Logger.Handler = (level, message, context) => {
        if (level === Level.WARN) warnings.push([message, context]);
      };
      const { env, collected } = spyEnv(clone(examples.env.push));
      const event = getEvent('form submit');
      const { elb } = await startFlow({
        logger: { level: 'WARN', handler },
        destinations: {
          linkedin: {
            code: { ...destinationLinkedIn, env },
            config: {
              settings: { apiKey: '123456' },
              mapping: {
                form: {
                  submit: {
                    settings: {
                      conversion: {
                        map: { id: { value: 12345 }, [key]: { value } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

      expect((await elb(event)).ok).toBe(true);
      expect(collected()).toEqual([
        [
          'window.lintrk',
          'track',
          { conversion_id: 12345, event_id: event.id, ...sent },
        ],
      ]);
      expect(warnings).toEqual([
        [
          expect.stringContaining(
            'LinkedIn sends mapped conversion values past its documented types',
          ),
          expect.objectContaining({
            code: 'mapping',
            event: 'form submit',
            mappingKey: key,
          }),
        ],
      ]);
    },
  );

  it.each(Object.entries(examples.step))('%s', async (name, example) => {
    const env = clone(examples.env.push);
    const { env: spiedEnv, collected } = spyEnv(env);

    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    const baseSettings: Partial<Settings> = { apiKey: '123456' };
    const { settings, config } = applyExample(example, baseSettings);

    if (example.command === 'consent') {
      if (!isConsent(example.in))
        throw new Error(`step example "${name}" has no consent input`);
      await elb('walker destination', {
        code: { ...dest, env: spiedEnv },
        config: { ...config, settings, consent: { marketing: true } },
      });
      await elb('walker consent', example.in);
    } else {
      if (!isEvent(example.in))
        throw new Error(`step example "${name}" has no event input`);
      const event = example.in;
      const mapping = isRule(example.mapping) ? example.mapping : undefined;
      const mappingConfig = mapping
        ? { [event.entity]: { [event.action]: mapping } }
        : undefined;

      await elb('walker destination', {
        code: { ...dest, env: spiedEnv },
        config: { ...config, settings, mapping: mappingConfig },
      });
      await elb(event);
    }

    expect(collected()).toEqual([...(example.out ?? [])]);
  });
});
