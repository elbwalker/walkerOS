import type { Flow } from '@walkeros/core';
import { getEvent } from '@walkeros/core';

/**
 * Destination bootstrap.
 * Given the canonical settings, init loads the Publytics script tag
 * with the configured site ID and installs the global `publytics` queue.
 */
export const init: Flow.StepExample = {
  title: 'Initialization',
  description:
    'Destination bootstrap loads the Publytics script for the configured site ID and installs the queue.',
  settings: {
    domain: 'example.com/AbC123',
  },
  config: {
    loadScript: true,
  },
  out: [
    [
      'script.appendChild',
      {
        src: 'https://api.publytics.net/js/script.manual.min.js',
        domain: 'example.com/AbC123',
      },
    ],
  ],
};

/** A page view needs no mapping: it is sent as the pageview Publytics counts. */
export const pageView: Flow.StepExample = {
  title: 'Page view',
  description: 'A page view fires a Publytics pageview without any mapping.',
  in: getEvent('page view', { timestamp: 1700000200000 }),
  out: [['window.publytics', 'pageview', {}]],
};

export const pageViewProps: Flow.StepExample = {
  title: 'Page view with custom dimensions',
  description:
    'A page view rule that maps data sends the pageview with the page title as a custom dimension.',
  in: getEvent('page view', { timestamp: 1700000202000 }),
  mapping: {
    data: {
      map: {
        props: {
          map: {
            title: 'data.title',
          },
        },
      },
    },
  },
  out: [
    [
      'window.publytics',
      'pageview',
      {
        props: {
          title: 'walkerOS documentation',
        },
      },
    ],
  ],
};

/** A rule name replaces the default, so a page view can be sent as any event. */
export const pageViewRenamed: Flow.StepExample = {
  public: false,
  description:
    'A page view rule with its own name sends that name instead of pageview.',
  in: getEvent('page view', { timestamp: 1700000203000 }),
  mapping: { name: 'landing' },
  out: [['window.publytics', 'landing', {}]],
};

export const customEvent: Flow.StepExample = {
  title: 'Custom event',
  description:
    'A generic entity action fires a Publytics custom event with mapped scalar props.',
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
      'window.publytics',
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

/** A silent rule sends no Publytics event. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no Publytics event.',
  in: getEvent('page view', { timestamp: 1700000600000 }),
  mapping: { silent: true },
  out: [],
};

/**
 * A revocation of the consent the destination requires. Publytics has no
 * consent mode, so the collector's consent gate is the only mechanism and no
 * vendor call is made.
 */
export const consentRevoke: Flow.StepExample = {
  public: false,
  description:
    'For a destination with config.consent { analytics: true }, revoking analytics makes no vendor call: Publytics has no consent mode, the collector stops sending.',
  command: 'consent',
  in: { analytics: false },
  out: [],
};
