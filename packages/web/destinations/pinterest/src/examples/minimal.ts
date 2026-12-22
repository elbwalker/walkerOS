import type { Flow } from '@walkeros/core';

/**
 * The settings the Pinterest Tag needs to deliver: the Tag ID. Init sends the
 * page visit; the mapping sends the order complete as `checkout` and ignores
 * every other event, as Pinterest defines no walkerOS event name.
 */
export const minimal: Flow.MinimalExample = {
  settings: { apiKey: '2612345678901' },
  config: {
    consent: { marketing: true },
    mapping: {
      '*': { '*': { ignore: true } },
      order: {
        complete: {
          name: 'checkout',
          data: {
            map: {
              value: 'data.value',
              currency: 'data.currency',
              order_id: 'data.id',
            },
          },
        },
      },
    },
  },
};
