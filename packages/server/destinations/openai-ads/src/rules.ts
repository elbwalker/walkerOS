import type { Rule, Rules } from './types';

// The rules of the destination's own mapping, one per walkerOS standard event,
// each with the walkerOS user id as external id, which OpenAI takes hashed.
export const pageView: Rule = {
  name: 'page_viewed',
  data: { map: { external_id: 'user.id' } },
};

export const productView: Rule = {
  name: 'contents_viewed',
  data: {
    map: {
      external_id: 'user.id',
      contents: {
        set: [
          {
            map: {
              id: 'data.id',
              name: 'data.name',
              amount: 'data.price',
              currency: 'data.currency',
            },
          },
        ],
      },
    },
  },
};

export const productAdd: Rule = {
  name: 'items_added',
  data: {
    map: {
      external_id: 'user.id',
      contents: {
        set: [
          {
            map: {
              id: 'data.id',
              name: 'data.name',
              quantity: 'data.quantity',
              amount: 'data.price',
              currency: 'data.currency',
            },
          },
        ],
      },
    },
  },
};

export const orderComplete: Rule = {
  name: 'order_created',
  data: {
    map: {
      // OpenAI deduplicates Pixel and server events on the id, and asks the
      // Pixel for the order id.
      id: 'data.id',
      external_id: 'user.id',
      // OpenAI calls amount the value of the whole event, without saying
      // gross or net: the gross total first, else the merchandise value.
      amount: ['data.total', 'data.value'],
      currency: 'data.currency',
      contents: {
        loop: [
          'nested',
          {
            condition: (entity: unknown) =>
              typeof entity === 'object' &&
              entity !== null &&
              'entity' in entity &&
              entity.entity === 'product',
            map: {
              id: 'data.id',
              name: 'data.name',
              quantity: 'data.quantity',
              amount: 'data.price',
            },
          },
        ],
      },
    },
  },
};

/**
 * The destination's own mapping: the walkerOS standard events as their
 * OpenAI types, every other event ignored. A `mapping` in the config replaces
 * it as a whole.
 */
export const rules: Rules = {
  page: { view: pageView },
  product: { view: productView, add: productAdd },
  order: { complete: orderComplete },
  '*': { '*': { ignore: true } },
};
