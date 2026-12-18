import type { Flow } from '@walkeros/core';

/**
 * The settings Criteo needs to deliver: the partner ID and the caller ID.
 * Criteo takes only the event names it defines, so the mapping sends page
 * views as viewPage and orders as trackTransaction with their products, and
 * skips the rest.
 */
export const minimal: Flow.MinimalExample = {
  settings: { partnerId: '12345', callerId: 'CALLER_ID' },
  config: {
    mapping: {
      '*': { '*': { ignore: true } },
      page: { view: { name: 'viewPage' } },
      order: {
        complete: {
          name: 'trackTransaction',
          data: {
            map: {
              id: 'data.id',
              item: {
                loop: [
                  'nested',
                  {
                    map: {
                      id: 'data.id',
                      price: 'data.price',
                      quantity: { key: 'data.quantity', value: 1 },
                    },
                  },
                ],
              },
            },
          },
        },
      },
    },
  },
};
