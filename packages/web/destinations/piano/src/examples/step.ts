import type { Flow } from '@walkeros/core';
import { getEvent } from '@walkeros/core';

const settings = {
  site: 123456789,
  collectDomain: 'https://example.pa-cd.com',
};

/**
 * Destination bootstrap.
 * With loadScript the script starts with settings.options as its data-config;
 * the first push configures the Piano `pa` SDK with the site id, the
 * collection domain and the options via setConfigurations.
 */
export const init: Flow.StepExample = {
  title: 'Initialization',
  description:
    'Destination bootstrap loads the Piano script with settings.options (here a privacy default) as its data-config, read when the SDK starts, then configures Piano with the site id, the collection domain and the options.',
  settings: { ...settings, options: { privacyDefaultMode: 'exempt' } },
  config: { loadScript: true },
  out: [
    [
      'window.pa.setConfigurations',
      { ...settings, privacyDefaultMode: 'exempt' },
    ],
  ],
};

export const pageView: Flow.StepExample = {
  title: 'Page view',
  description:
    "A page view fires a Piano page.display event with the page name and chapter; its options set the destination's site and collection domain on that event.",
  in: getEvent('page view', { timestamp: 1700000200000 }),
  mapping: {
    name: 'page.display',
    data: {
      map: {
        page: 'data.title',
        page_chapter1: 'globals.pagegroup',
      },
    },
  },
  out: [
    [
      'window.pa.sendEvent',
      'page.display',
      {
        page: 'walkerOS documentation',
        page_chapter1: 'docs',
      },
      {},
    ],
  ],
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'A completed order fires a Piano transaction.confirmation event with the transaction id, the turnover including tax and the currency, the properties Sales Insights reads.',
  in: getEvent('order complete', { timestamp: 1700000201000 }),
  mapping: {
    name: 'transaction.confirmation',
    data: {
      map: {
        transaction_id: 'data.id',
        cart_turnovertaxincluded: 'data.total',
        cart_currency: 'data.currency',
      },
    },
  },
  out: [
    [
      'window.pa.sendEvent',
      'transaction.confirmation',
      {
        transaction_id: '0rd3r1d',
        cart_turnovertaxincluded: 467.22,
        cart_currency: 'EUR',
      },
      {},
    ],
  ],
};

export const customEvent: Flow.StepExample = {
  title: 'Custom event',
  description:
    'A generic entity action fires a Piano click.action event with the click name.',
  in: getEvent('entity action', { timestamp: 1700000202000 }),
  mapping: {
    name: 'click.action',
    data: {
      map: {
        click: 'data.string',
      },
    },
  },
  out: [
    [
      'window.pa.sendEvent',
      'click.action',
      {
        click: 'foo',
      },
      {},
    ],
  ],
};

/** A silent rule sends no Piano event. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no Piano event.',
  in: getEvent('page view', { timestamp: 1700000203000 }),
  mapping: { silent: true },
  out: [],
};

/**
 * Piano sends only on sendEvent, which the collector stops for a revoked
 * consent; the destination has no consent call to make.
 */
export const consentRevoke: Flow.StepExample = {
  public: false,
  description:
    'Piano Analytics sends only when the destination calls sendEvent, which walkerOS stops for a consent-gated destination after a revocation, so no consent call is needed.',
  command: 'consent',
  in: { analytics: false },
  out: [],
};
