import type { Flow } from '@walkeros/core';
import { getEvent } from '@walkeros/core';

/**
 * Destination bootstrap.
 * Given the canonical settings, init loads the A7s Analytics privacy script
 * with the configured site key and installs the global `a7s` queue.
 */
export const init: Flow.StepExample = {
  title: 'Initialization',
  description:
    'Destination bootstrap loads the A7s Analytics privacy script for the configured site key and installs the queue.',
  settings: {
    siteKey: 'site_example123',
  },
  config: {
    loadScript: true,
  },
  out: [
    [
      'script.appendChild',
      {
        src: 'https://a7s.ai/js/a7s-privacy.js',
        site: 'site_example123',
        urlPrivacy: 'standard',
        referrerpolicy: 'no-referrer',
      },
    ],
  ],
};

/** A page view needs no mapping: it is sent as a7s('pageview'). */
export const pageView: Flow.StepExample = {
  title: 'Page view',
  description:
    'A page view fires an A7s Analytics pageview call without any mapping.',
  in: getEvent('page view', { timestamp: 1700000200000 }),
  out: [['window.a7s', 'pageview']],
};

/** A rule name replaces the default, so a page view can be sent as any event. */
export const pageViewRenamed: Flow.StepExample = {
  public: false,
  description:
    'A page view rule with its own name sends that name instead of pageview.',
  in: getEvent('page view', { timestamp: 1700000203000 }),
  mapping: { name: 'landing' },
  out: [['window.a7s', 'landing']],
};

export const customEvent: Flow.StepExample = {
  title: 'Custom event',
  description:
    'A generic entity action fires an A7s Analytics custom event with mapped scalar properties.',
  in: getEvent('entity action', { timestamp: 1700000201000 }),
  mapping: {
    name: 'signup',
    data: {
      map: {
        string: 'data.string',
        number: 'data.number',
        boolean: 'data.boolean',
      },
    },
  },
  out: [
    [
      'window.a7s',
      'signup',
      {
        string: 'foo',
        number: 1,
        boolean: true,
      },
    ],
  ],
};

export const revenue: Flow.StepExample = {
  title: 'Revenue',
  description:
    'A completed order sends an A7s Analytics revenue event with amount, currency and orderId.',
  in: getEvent('order complete', { timestamp: 1700000202000 }),
  mapping: {
    name: 'revenue',
    data: {
      map: {
        amount: 'data.total',
        currency: 'data.currency',
        orderId: 'data.id',
      },
    },
  },
  out: [
    [
      'window.a7s',
      'revenue',
      {
        amount: 467.22,
        currency: 'EUR',
        orderId: '0rd3r1d',
      },
    ],
  ],
};

/** A silent rule sends no A7s Analytics event. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no A7s Analytics event.',
  in: getEvent('page view', { timestamp: 1700000600000 }),
  mapping: { silent: true },
  out: [],
};

/** A revenue event missing amount or currency fails with missing-input. */
export const missingInput: Flow.StepExample = {
  public: false,
  description:
    'A revenue event without a finite non-negative amount and 3-letter currency code fails with missing-input.',
  in: { name: 'order complete' },
  mapping: {
    name: 'revenue',
    data: {
      map: {
        amount: 'data.total',
        currency: 'data.currency',
        orderId: 'data.id',
      },
    },
  },
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

/**
 * A revocation of the consent the destination requires. A7s Analytics has no
 * consent mode, so the collector stops forwarding walkerOS events without
 * issuing a vendor consent command; any automatic page views from an already
 * loaded A7s script are not stopped until the page reloads.
 */
export const consentRevoke: Flow.StepExample = {
  public: false,
  description:
    'For a destination with config.consent { analytics: true }, revoking analytics stops forwarding walkerOS events (no vendor consent call is sent by walkerOS); automatic page views from an already loaded A7s script continue until page reload.',
  command: 'consent',
  in: { analytics: false },
  out: [],
};
