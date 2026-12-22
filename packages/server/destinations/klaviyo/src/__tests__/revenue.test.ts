import { createEvent } from '@walkeros/core';
import type { Settings } from '../types';
import { flowWith, recording } from './support';

describe('klaviyo revenue', () => {
  it.each<[string, object, Partial<Settings>, object, string | undefined]>([
    [
      'the currency of the event',
      { value: 99.99, currency: 'EUR' },
      { currency: 'USD' },
      { value: 99.99, valueCurrency: 'EUR' },
      undefined,
    ],
    [
      'settings.currency when the event has none',
      { value: 99.99 },
      { currency: 'USD' },
      { value: 99.99, valueCurrency: 'USD' },
      undefined,
    ],
    [
      'no currency, and says so',
      { value: 99.99 },
      {},
      { value: 99.99 },
      'currency',
    ],
    [
      'a text value as mapped, and says so',
      { value: '12,50', currency: 'EUR' },
      {},
      { value: '12,50', valueCurrency: 'EUR' },
      'value',
    ],
    ['no revenue without a value, and says so', {}, {}, {}, 'value'],
  ])('sends %s', async (_name, data, settings, revenue, warned) => {
    const { events, env } = recording();
    const { collector, lines } = await flowWith(
      {
        settings,
        mapping: {
          order: {
            complete: {
              settings: { value: 'data.value', currency: 'data.currency' },
            },
          },
        },
      },
      env,
    );

    const result = await collector.push(
      createEvent({
        name: 'order complete',
        user: { email: 'a@x.com' },
        data: { ...data },
      }),
    );

    expect(result.ok).toBe(true);
    const [{ value, valueCurrency }] = events;
    expect({ value, valueCurrency }).toEqual(revenue);
    expect(lines).toEqual(
      warned
        ? [
            [
              expect.any(String),
              expect.objectContaining({ code: 'mapping', error: warned }),
            ],
          ]
        : [],
    );
  });
});
