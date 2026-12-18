import type { Flow } from '@walkeros/core';
import { getEvent } from '@walkeros/core';

/**
 * Destination bootstrap.
 * Given the canonical settings, init loads Plausible's manual build with
 * revenue for the configured domain and installs the global `plausible`
 * queue.
 */
export const init: Flow.StepExample = {
  title: 'Initialization',
  description:
    "Destination bootstrap loads Plausible's manual script with revenue for the configured domain and installs the queue.",
  settings: {
    domain: 'example.com',
  },
  config: {
    loadScript: true,
  },
  out: [
    [
      'script.appendChild',
      {
        src: 'https://plausible.io/js/script.manual.revenue.js',
        domain: 'example.com',
      },
    ],
  ],
};

/**
 * A page view counts as Plausible's pageview at the URL the event was
 * captured on, so a call the queue or the consent gate held keeps its page.
 */
export const pageView: Flow.StepExample = {
  title: 'Page view',
  description:
    "A page view counts as a Plausible pageview, sent with the event's source.url as the page URL.",
  in: getEvent('page view', {
    timestamp: 1700000202000,
    source: { type: 'browser', url: 'https://example.com/docs/' },
  }),
  mapping: { name: 'pageview' },
  out: [['window.plausible', 'pageview', { url: 'https://example.com/docs/' }]],
};

/** A url the rule maps wins over the event's source.url. */
export const mappedUrlWins: Flow.StepExample = {
  public: false,
  description: "A url the rule maps is sent instead of the event's source.url.",
  in: getEvent('page view', {
    timestamp: 1700000203000,
    source: { type: 'browser', url: 'https://example.com/docs/' },
  }),
  mapping: {
    name: 'pageview',
    data: { map: { url: { value: 'https://example.com/virtual/' } } },
  },
  out: [
    ['window.plausible', 'pageview', { url: 'https://example.com/virtual/' }],
  ],
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'A completed order fires a Plausible purchase event with revenue currency and amount.',
  in: getEvent('order complete', { timestamp: 1700000200000 }),
  mapping: {
    name: 'purchase',
    data: {
      map: {
        revenue: {
          map: {
            currency: { value: 'EUR' },
            amount: 'data.value',
          },
        },
      },
    },
  },
  out: [
    [
      'window.plausible',
      'purchase',
      {
        revenue: {
          currency: 'EUR',
          amount: 462,
        },
      },
    ],
  ],
};

export const customEvent: Flow.StepExample = {
  title: 'Custom event',
  description:
    'A generic entity action fires a Plausible custom event with mapped scalar props.',
  in: getEvent('entity action', { timestamp: 1700000201000 }),
  mapping: {
    name: 'Custom Event',
    data: {
      map: {
        props: {
          map: {
            string: 'data.string',
            number: 'data.number',
            boolean: 'data.boolean',
          },
        },
      },
    },
  },
  out: [
    [
      'window.plausible',
      'Custom Event',
      {
        props: {
          string: 'foo',
          number: 1,
          boolean: true,
        },
      },
    ],
  ],
};

/** A silent rule sends no Plausible event. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no Plausible event.',
  in: getEvent('page view', { timestamp: 1700000600000 }),
  mapping: { silent: true },
  out: [],
};

/**
 * A revocation of the consent the destination requires. Plausible has no
 * consent mode, so the collector's consent gate is the only mechanism and no
 * vendor call is made.
 */
export const consentRevoke: Flow.StepExample = {
  public: false,
  description:
    'For a destination with config.consent { marketing: true }, revoking marketing makes no vendor call: Plausible has no consent mode, the collector stops sending.',
  command: 'consent',
  in: { marketing: false },
  out: [],
};
