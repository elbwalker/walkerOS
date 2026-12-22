jest.mock('@amplitude/analytics-node', () => ({ __esModule: true }));

import { startFlow } from '@walkeros/collector';
import type { WalkerOS } from '@walkeros/core';
import { clone, createEvent, getEvent, Level } from '@walkeros/core';
import { destinationAmplitude } from '..';
import { examples } from '../dev';
import type { Env, EventOptions } from '../types';

/**
 * The examples env, whose track answers the way the SDK does: it resolves
 * with the HTTP code, 503 for the events `fails` picks.
 */
function envFailing(fails: (options?: EventOptions) => boolean): Env {
  const env: Env = clone(examples.env.push);
  const amplitude = env.amplitude;
  if (!amplitude) throw new Error('examples env has no amplitude');
  amplitude.track = (_type, _properties, options) => ({
    promise: Promise.resolve(
      fails(options)
        ? { code: 503, message: 'Service Unavailable' }
        : { code: 200, message: 'OK' },
    ),
  });
  return env;
}

describe('amplitude send failures', () => {
  it('fails a single push (batching off) when Amplitude answers with an error code', async () => {
    const { collector } = await startFlow({
      logger: { level: 'ERROR', handler: () => undefined },
      destinations: {
        amplitude: {
          code: destinationAmplitude,
          config: { settings: { apiKey: 'test' }, batch: undefined },
          env: envFailing(() => true),
        },
      },
    });

    const result = await collector.push(getEvent('page view'));

    expect(result.ok).toBe(false);
    expect(result.failed?.amplitude?.reason).toMatchObject({
      code: 'transport',
      status: 503,
      retryable: true,
      message: 'Amplitude track failed (code 503)',
    });
    expect(collector.destinations.amplitude.dlq).toHaveLength(1);

    await collector.command('shutdown');
  });

  it('gives each entry of a batch its own outcome', async () => {
    const { collector } = await startFlow({
      logger: { level: 'ERROR', handler: () => undefined },
      destinations: {
        amplitude: {
          code: destinationAmplitude,
          config: {
            settings: {
              apiKey: 'test',
              identify: { map: { user_id: 'user.id' } },
            },
          },
          env: envFailing((options) => options?.user_id === 'bad'),
        },
      },
    });

    for (const id of ['user-a', 'bad', 'user-b'])
      await collector.push(createEvent({ name: 'page view', user: { id } }));
    await collector.command('flush');

    const status = collector.status.destinations.amplitude;
    expect(status.count).toBe(2);
    expect(status.failed).toBe(1);
    expect(collector.destinations.amplitude.dlq).toHaveLength(1);

    await collector.command('shutdown');
  });

  it.each<['user_id' | 'device_id', string, WalkerOS.Properties, unknown]>([
    ['user_id', 'data.uid', { uid: 12345 }, 12345],
    ['device_id', 'data.did', { did: { id: 1 } }, { id: 1 }],
  ])(
    'sends a mapped %s outside its documented type as mapped, with one WARN',
    async (field, path, data, sent) => {
      const options: EventOptions[] = [];
      const warns: Array<[string, unknown]> = [];
      const env = envFailing(() => false);
      const amplitude = env.amplitude;
      if (!amplitude) throw new Error('examples env has no amplitude');
      const track = amplitude.track;
      amplitude.track = (type, properties, eventOptions) => {
        if (eventOptions) options.push(eventOptions);
        return track(type, properties, eventOptions);
      };
      const { collector } = await startFlow({
        logger: {
          level: 'WARN',
          handler: (level, message, context) => {
            if (level === Level.WARN) warns.push([message, context]);
          },
        },
        destinations: {
          amplitude: {
            code: destinationAmplitude,
            config: {
              settings: {
                apiKey: 'test',
                identify: { map: { [field]: path } },
              },
              batch: undefined,
            },
            env,
          },
        },
      });

      const result = await collector.push(
        createEvent({ name: 'page view', data }),
      );

      expect(result.ok).toBe(true);
      expect(options.map((sentOptions) => sentOptions[field])).toEqual([sent]);
      expect(warns).toEqual([
        [
          expect.stringContaining(
            'Amplitude got mapped values outside its documented type',
          ),
          expect.objectContaining({ event: 'page view', error: field }),
        ],
      ]);

      await collector.command('shutdown');
    },
  );

  it('says at DEBUG which mapping a declared skip found nothing for', async () => {
    const lines: Array<[string, unknown]> = [];
    const { collector } = await startFlow({
      logger: {
        level: 'DEBUG',
        handler: (_level, message, context) => lines.push([message, context]),
      },
      destinations: {
        amplitude: {
          code: destinationAmplitude,
          config: {
            settings: { apiKey: 'test' },
            batch: undefined,
            mapping: {
              company: {
                update: {
                  silent: true,
                  settings: {
                    group: {
                      map: { type: { value: 'company' }, name: 'data.company' },
                    },
                  },
                },
              },
            },
          },
          env: envFailing(() => false),
        },
      },
    });

    await collector.push(createEvent({ name: 'company update', data: {} }));

    expect(
      lines.filter(([message]) => message.includes('resolved to nothing')),
    ).toEqual([
      [
        'Amplitude skipped group: group resolved to nothing',
        expect.objectContaining({ event: 'company update' }),
      ],
    ]);

    await collector.command('shutdown');
  });
});
