import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';

/**
 * Meta Pixel step examples. The four standard events follow Meta's Pixel
 * reference, run with the settings `{ pixelId: '1234567890' }`. Each out is
 * the call recorded on `window.fbq`: `trackSingle` names the pixel, so a
 * second pixel on the page does not receive the event, and the last argument
 * carries the walkerOS event id as `eventID`, so the Conversions API can
 * deduplicate it.
 *
 * Functions in mappings are published as source code, so they must not use
 * imported helpers.
 */

/**
 * Destination bootstrap.
 * Given the canonical settings, init loads the Meta Pixel script and calls
 * fbq('init', pixelId).
 */
export const init: Flow.StepExample = {
  title: 'Pixel init',
  description:
    'The destination loads the Meta Pixel script and initializes it with the configured pixelId.',
  settings: {
    pixelId: '1234567890',
  },
  config: {
    loadScript: true,
  },
  out: [['window.fbq', 'init', '1234567890']],
};

export const autoConfigOff: Flow.StepExample = {
  title: 'Automatic configuration off',
  description:
    "With autoConfig false, the destination sends Meta's off switch for automatic configuration with its pixelId before it initializes the pixel.",
  settings: {
    pixelId: '1234567890',
    autoConfig: false,
  },
  config: {
    loadScript: true,
  },
  out: [
    ['window.fbq', 'set', 'autoConfig', false, '1234567890'],
    ['window.fbq', 'init', '1234567890'],
  ],
};

export const initPrivacyOptions: Flow.StepExample = {
  title: 'Privacy options',
  description:
    "With settings.dataProcessingOptions for Limited Data Use in California and settings.autoConfig false, the destination sends Meta's dataProcessingOptions and its automatic configuration off switch before it initializes the pixel.",
  settings: {
    pixelId: '1234567890',
    dataProcessingOptions: { options: ['LDU'], country: 1, state: 1000 },
    autoConfig: false,
  },
  config: {
    loadScript: true,
  },
  out: [
    ['window.fbq', 'dataProcessingOptions', ['LDU'], 1, 1000],
    ['window.fbq', 'set', 'autoConfig', false, '1234567890'],
    ['window.fbq', 'init', '1234567890'],
  ],
};

export const pageView: Flow.StepExample = {
  title: 'Page view',
  description:
    'A page view is sent to Meta Pixel as the PageView standard event, with the event id for deduplication.',
  in: getEvent('page view'),
  out: [
    [
      'window.fbq',
      'trackSingle',
      '1234567890',
      'PageView',
      {},
      { eventID: 'f0cc5f6fec3d8eeb' },
    ],
  ],
};

export const viewContent: Flow.StepExample = {
  title: 'View content',
  description:
    'A product view is mapped to the Meta Pixel ViewContent standard event with product contents, currency and value.',
  in: getEvent('product view'),
  mapping: {
    name: 'ViewContent',
    data: {
      map: {
        content_type: { value: 'product' },
        contents: {
          set: [
            {
              map: {
                id: 'data.id',
                quantity: { key: 'data.quantity', value: 1 },
              },
            },
          ],
        },
        currency: { key: 'data.currency', value: 'EUR' },
        value: 'data.price',
      },
    },
  },
  out: [
    [
      'window.fbq',
      'trackSingle',
      '1234567890',
      'ViewContent',
      {
        content_type: 'product',
        contents: [{ id: 'ers', quantity: 1 }],
        currency: 'EUR',
        value: 420,
      },
      { eventID: 'db22fb16c70f663d' },
    ],
  ],
};

/** The add to cart rule: the value is the price times the quantity. */
const addToCartRule = {
  name: 'AddToCart',
  data: {
    map: {
      content_type: { value: 'product' },
      contents: {
        set: [
          {
            map: {
              id: 'data.id',
              quantity: { key: 'data.quantity', value: 1 },
            },
          },
        ],
      },
      currency: { key: 'data.currency', value: 'EUR' },
      value: {
        fn: (event: unknown) => {
          const data =
            typeof event === 'object' &&
            event !== null &&
            'data' in event &&
            typeof event.data === 'object' &&
            event.data !== null
              ? event.data
              : {};
          const price =
            'price' in data && typeof data.price === 'number'
              ? data.price
              : undefined;
          const quantity =
            'quantity' in data && typeof data.quantity === 'number'
              ? data.quantity
              : 1;
          return price === undefined ? undefined : price * quantity;
        },
      },
    },
  },
};

export const addToCart: Flow.StepExample = {
  title: 'Add to cart',
  description:
    'A product add is mapped to the Meta Pixel AddToCart standard event with product contents, currency and value, the price times the quantity (1 when the event has none).',
  in: getEvent('product add'),
  mapping: addToCartRule,
  out: [
    [
      'window.fbq',
      'trackSingle',
      '1234567890',
      'AddToCart',
      {
        content_type: 'product',
        contents: [{ id: 'ers', quantity: 1 }],
        currency: 'EUR',
        value: 420,
      },
      { eventID: '83e860384d50953f' },
    ],
  ],
};

export const addToCartQuantityTwo: Flow.StepExample = {
  public: false,
  description:
    'A product add of two units sends the price times the quantity as the AddToCart value.',
  in: getEvent('product add', {
    data: { ...getEvent('product add').data, quantity: 2 },
  }),
  mapping: addToCartRule,
  out: [
    [
      'window.fbq',
      'trackSingle',
      '1234567890',
      'AddToCart',
      {
        content_type: 'product',
        contents: [{ id: 'ers', quantity: 2 }],
        currency: 'EUR',
        value: 840,
      },
      { eventID: '83e860384d50953f' },
    ],
  ],
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'An order complete is mapped to the Meta Pixel Purchase standard event with value, currency, product contents and item count.',
  in: getEvent('order complete'),
  mapping: {
    name: 'Purchase',
    data: {
      map: {
        content_type: { value: 'product' },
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
                quantity: { key: 'data.quantity', value: 1 },
              },
            },
          ],
        },
        currency: { key: 'data.currency', value: 'EUR' },
        num_items: {
          fn: (event: unknown) =>
            typeof event === 'object' &&
            event !== null &&
            'nested' in event &&
            Array.isArray(event.nested)
              ? event.nested.filter(
                  (entity: unknown) =>
                    typeof entity === 'object' &&
                    entity !== null &&
                    'entity' in entity &&
                    entity.entity === 'product',
                ).length
              : 0,
        },
        value: 'data.value',
      },
    },
  },
  out: [
    [
      'window.fbq',
      'trackSingle',
      '1234567890',
      'Purchase',
      {
        content_type: 'product',
        contents: [
          { id: 'ers', quantity: 1 },
          { id: 'cc', quantity: 1 },
        ],
        currency: 'EUR',
        num_items: 2,
        value: 462,
      },
      { eventID: '235d0d7bd7a213f2' },
    ],
  ],
};

export const initiateCheckout: Flow.StepExample = {
  public: false,
  title: 'Initiate checkout',
  description:
    'A cart view event is mapped to the Meta Pixel InitiateCheckout standard event with value and product contents.',
  in: getEvent('cart view'),
  mapping: {
    name: 'InitiateCheckout',
    data: {
      map: {
        value: 'data.value',
        currency: { value: 'EUR' },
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
                quantity: { key: 'data.quantity', value: 1 },
              },
            },
          ],
        },
        num_items: {
          fn: (event: unknown) =>
            typeof event === 'object' &&
            event !== null &&
            'nested' in event &&
            Array.isArray(event.nested)
              ? event.nested.filter(
                  (entity: unknown) =>
                    typeof entity === 'object' &&
                    entity !== null &&
                    'entity' in entity &&
                    entity.entity === 'product',
                ).length
              : 0,
        },
      },
    },
  },
  out: [
    [
      'window.fbq',
      'trackSingle',
      '1234567890',
      'InitiateCheckout',
      {
        currency: 'EUR',
        value: 840,
        contents: [{ id: 'ers', quantity: 2 }],
        num_items: 1,
      },
      { eventID: '17fc82ac689238a0' },
    ],
  ],
};

export const customEventWithTrackCustom: Flow.StepExample = {
  public: false,
  title: 'Custom event',
  description:
    'A video complete event is sent as a Meta Pixel trackSingleCustom call with a custom event name and parameters.',
  in: createEvent({
    name: 'video complete',
    id: '1700000005-gr0up-1',
    data: { id: 'v1d30', duration: 120 },
  }),
  mapping: {
    settings: { trackCustom: 'VideoComplete' },
    data: {
      map: {
        video_id: 'data.id',
        duration: 'data.duration',
      },
    },
  },
  out: [
    [
      'window.fbq',
      'trackSingleCustom',
      '1234567890',
      'VideoComplete',
      { video_id: 'v1d30', duration: 120 },
      { eventID: '1700000005-gr0up-1' },
    ],
  ],
};

/** A silent rule sends no fbq event. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no fbq event.',
  in: getEvent('page view'),
  mapping: { silent: true },
  out: [],
};

/**
 * A revocation of the consent the destination requires pauses the pixel's
 * own fires: config.consent { marketing: true }, granted first, then revoked.
 */
export const consentRevoke: Flow.StepExample = {
  public: false,
  description:
    'For a destination with config.consent { marketing: true }, revoking marketing calls fbq consent revoke, so the pixel stops its own fires too.',
  command: 'consent',
  in: { marketing: false },
  out: [['window.fbq', 'consent', 'revoke']],
};

/**
 * An event that carries its own marketing consent reaches the destination
 * after a revocation (a held event the collector releases): it is handed to
 * the paused pixel as mapped, and the push writes one not-sent line.
 */
export const pushWhilePaused: Flow.StepExample = {
  public: false,
  description:
    'After a consent revoke, an event with its own marketing consent is handed to the paused pixel as mapped, with one not-sent line: Meta holds or drops the fire.',
  in: getEvent('product view', { consent: { marketing: true } }),
  config: { consent: { marketing: true } },
  out: [
    [
      'window.fbq',
      'trackSingle',
      '1234567890',
      'product view',
      {},
      { eventID: 'db22fb16c70f663d' },
    ],
  ],
};
