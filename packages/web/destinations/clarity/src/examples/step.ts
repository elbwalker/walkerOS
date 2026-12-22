import type { Flow, WalkerOS } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * Default event forwarding - every walkerOS event becomes Clarity.event(name).
 * No mapping rule; the destination's default push behavior fires.
 */
export const defaultEventForwarding: Flow.StepExample<Partial<Settings>> = {
  title: 'Default event',
  description:
    'A walker event becomes a Clarity.event call with the event name as the Clarity custom event.',
  in: getEvent('product view', { timestamp: 1700000100000 }),
  out: [['clarity.event', 'product view']],
};

/**
 * Wildcard ignore pattern - the standard walkerOS way to suppress noisy events.
 * The destination forwards by default; users opt OUT via `"*": { "*": { ignore: true } }`
 * plus explicit allows. This example IS an ignored event - the destination
 * must produce zero calls.
 */
export const wildcardIgnored: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: createEvent({ name: 'debug noise', timestamp: 1700000101000 }),
  mapping: { ignore: true },
  out: [],
};

/**
 * Identity via settings.identify (per-event, user login).
 * Resolves positional args for Clarity.identify(customId, sessionId, pageId, friendlyName).
 * Trailing undefined args are omitted, so all four args are passed when friendlyName is set.
 * Then fires the default Clarity.event(...) forwarding.
 */
export const userLoginIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'User login identify',
  description:
    'A user login fires Clarity.identify with custom id, session id, page id, and friendly name then tracks the event.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000102000,
    data: { id: 'u-123', name: 'Jane Doe' },
    globals: { pagegroup: 'shop', pagetype: 'home' },
  }),
  mapping: {
    settings: {
      identify: {
        map: {
          customId: 'data.id',
          customSessionId: 'user.session',
          customPageId: 'globals.pagetype',
          friendlyName: 'data.name',
        },
      },
    },
  },
  out: [
    ['clarity.identify', 'u-123', 's3ss10n', 'home', 'Jane Doe'],
    ['clarity.event', 'user login'],
  ],
};

/**
 * Destination-level settings.identify - Clarity officially recommends calling
 * identify() on every page load. walkerOS expresses this via destination-level
 * `settings.identify`, which fires on every push.
 */
export const destinationLevelIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Destination identify',
  description:
    "With settings.identify mapping customId to 'user.id', the destination calls Clarity.identify on every push, as Clarity recommends, before the event.",
  in: getEvent('page view', { timestamp: 1700000103000 }),
  settings: {
    identify: {
      map: {
        customId: 'user.id',
      },
    },
  },
  out: [
    ['clarity.identify', 'us3r'],
    ['clarity.event', 'page view'],
  ],
};

/**
 * Explicit custom tags via mapping.settings.set.
 * Each resolved key → Clarity.setTag(key, value). Tags fire after identify
 * but before the default event.
 */
export const productViewWithTags: Flow.StepExample<Partial<Settings>> = {
  title: 'Custom tags',
  description:
    'A product view sets Clarity session tags such as product color and id before firing the event.',
  in: getEvent('product view', { timestamp: 1700000104000 }),
  mapping: {
    settings: {
      set: {
        map: {
          product_color: 'data.color',
          product_id: 'data.id',
        },
      },
    },
  },
  out: [
    ['clarity.setTag', 'product_color', 'black'],
    ['clarity.setTag', 'product_id', 'ers'],
    ['clarity.event', 'product view'],
  ],
};

/**
 * Array tag values - Clarity.setTag(key, value) natively accepts string[].
 * walkerOS array values are passed through unchanged (each element is
 * coerced to string, but the array shape is preserved - no flattening,
 * no splitting into multiple calls).
 */
export const arrayTagValue: Flow.StepExample<Partial<Settings>> = {
  title: 'Array tag values',
  description:
    'Array values such as product tags are passed through to Clarity.setTag preserving the array shape.',
  in: getEvent('product view', {
    timestamp: 1700000105000,
    data: {
      id: 'ers',
      name: 'Everyday Ruck Snack',
      color: 'black',
      size: 'l',
      price: 420,
      currency: 'EUR',
      tags: ['sale', 'featured'],
    },
  }),
  mapping: {
    settings: {
      set: {
        map: {
          product_tags: 'data.tags',
        },
      },
    },
  },
  out: [
    ['clarity.setTag', 'product_tags', ['sale', 'featured']],
    ['clarity.event', 'product view'],
  ],
};

/**
 * Session priority upgrade - mark this session as important so Clarity retains
 * it beyond the sampling cap. upgrade fires before the default event.
 */
export const orderCompleteUpgrade: Flow.StepExample<Partial<Settings>> = {
  title: 'Upgrade session',
  description:
    'A completed order upgrades the Clarity session priority so it is retained beyond the sampling cap.',
  in: getEvent('order complete', { timestamp: 1700000106000 }),
  mapping: {
    name: 'Purchase',
    settings: {
      upgrade: { value: 'purchase' },
    },
  },
  out: [
    ['clarity.upgrade', 'purchase'],
    ['clarity.event', 'Purchase'],
  ],
};

/**
 * A rule's include (or config.include, for every event) flattens a walkerOS
 * event section into Clarity.setTag calls.
 * Primitives coerce to strings; arrays pass through as string[].
 * The example includes `data` only; keys become `data_<field>`.
 */
export const orderCompleteInclude: Flow.StepExample<Partial<Settings>> = {
  title: 'Include data as tags',
  description:
    'A mapping include flattens the event data section into Clarity.setTag calls before the event fires.',
  in: getEvent('order complete', { timestamp: 1700000107000 }),
  mapping: {
    include: ['data'],
  },
  out: [
    ['clarity.setTag', 'data_id', '0rd3r1d'],
    ['clarity.setTag', 'data_currency', 'EUR'],
    ['clarity.setTag', 'data_value', '462'],
    ['clarity.setTag', 'data_tax', '73.76'],
    ['clarity.setTag', 'data_shipping', '5.22'],
    ['clarity.setTag', 'data_total', '467.22'],
    ['clarity.event', 'order complete'],
  ],
};

/**
 * Combined-feature rule - Clarity's canonical usage pattern: identify the
 * user, set session tags, upgrade session priority, then fire the event.
 * This is the authoritative test for the push execution order
 * (identify → tags → upgrade → event).
 */
export const combinedFeatures: Flow.StepExample<Partial<Settings>> = {
  title: 'Combined features',
  description:
    'A purchase identifies the user, sets an order tag, upgrades the session, and fires the Clarity event in order.',
  in: getEvent('order complete', { timestamp: 1700000108000 }),
  mapping: {
    name: 'Purchase',
    settings: {
      identify: { map: { customId: 'user.id' } },
      set: { map: { order_id: 'data.id' } },
      upgrade: { value: 'purchase' },
    },
  },
  out: [
    ['clarity.identify', 'us3r'],
    ['clarity.setTag', 'order_id', '0rd3r1d'],
    ['clarity.upgrade', 'purchase'],
    ['clarity.event', 'Purchase'],
  ],
};

/**
 * mapping.silent - the rule runs (set/identify/upgrade all execute) but the
 * default Clarity.event(...) call is suppressed. Useful for page view, where
 * Clarity has its own page tracking and you only want to set tags.
 */
export const pageViewSilent: Flow.StepExample<Partial<Settings>> = {
  title: 'Tags without event',
  description:
    'A page view sets Clarity tags while silent suppresses the event, letting Clarity handle page tracking itself.',
  in: getEvent('page view', { timestamp: 1700000109000 }),
  mapping: {
    silent: true,
    settings: {
      set: {
        map: {
          page_id: 'data.id',
        },
      },
    },
  },
  out: [['clarity.setTag', 'page_id', '/docs/']],
};

/**
 * Consent translation via settings.consent.
 * walkerOS consent { analytics: true, marketing: true } with the mapping
 * { analytics: 'analytics_Storage', marketing: 'ad_Storage' } fires:
 *   Clarity.consentV2({ analytics_Storage: 'granted', ad_Storage: 'granted' })
 *
 * Uses the canonical StepExample.command='consent' pattern: the test runner
 * dispatches via elb('walker consent', in) instead of pushing an event.
 */
export const consentGrantBoth: Flow.StepExample<Partial<Settings>> = {
  title: 'Consent granted',
  description:
    'With settings.consent mapping analytics to analytics_Storage and marketing to ad_Storage, a walker consent command granting both calls Clarity.consentV2 with both granted.',
  command: 'consent',
  in: { analytics: true, marketing: true } as WalkerOS.Consent,
  settings: {
    consent: {
      analytics: 'analytics_Storage',
      marketing: 'ad_Storage',
    },
  },
  out: [
    [
      'clarity.consentV2',
      { analytics_Storage: 'granted', ad_Storage: 'granted' },
    ],
  ],
};

/**
 * Consent revocation - after analytics and marketing are granted (Clarity
 * loads), revoking them calls Clarity.consentV2(...) with denied flags. The
 * destination does NOT call the legacy `Clarity.consent(false)` API at all -
 * consentV2 is the single source of truth for consent state. The destination
 * is never loaded under denied consent, so the revoke acts on an
 * already-granted destination.
 */
export const consentRevoke: Flow.StepExample<Partial<Settings>> = {
  title: 'Consent revoked',
  description:
    'With settings.consent mapping analytics to analytics_Storage and marketing to ad_Storage, a walker consent command denying both calls Clarity.consentV2 with denied flags.',
  command: 'consent',
  in: { analytics: false, marketing: false } as WalkerOS.Consent,
  settings: {
    consent: {
      analytics: 'analytics_Storage',
      marketing: 'ad_Storage',
    },
  },
  out: [
    [
      'clarity.consentV2',
      { analytics_Storage: 'denied', ad_Storage: 'denied' },
    ],
  ],
};

/**
 * Two walkerOS keys mapped to one Clarity category: the category is granted
 * only when both are granted in the consent state.
 */
export const consentTwoKeysOneCategory: Flow.StepExample<Partial<Settings>> = {
  title: 'Two keys, one category',
  description:
    'With settings.consent mapping statistics and analytics to analytics_Storage, a grant of analytics alone keeps analytics_Storage denied: a category is granted only when every key mapped to it is granted.',
  command: 'consent',
  in: { analytics: true, marketing: true },
  settings: {
    consent: {
      statistics: 'analytics_Storage',
      analytics: 'analytics_Storage',
      marketing: 'ad_Storage',
    },
  },
  out: [
    [
      'clarity.consentV2',
      { analytics_Storage: 'denied', ad_Storage: 'granted' },
    ],
  ],
};

/** A silent rule without settings of its own calls nothing. */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description: 'A rule with silent: true and no settings calls nothing.',
  in: getEvent('page view', { timestamp: 1700000110000 }),
  mapping: { silent: true },
  out: [],
};

/** The Clarity SDK is unreachable: its init fails, so the push reports it. */
export const clarityUnreachable: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'The Clarity SDK fails, so the destination does not start: the push fails with vendor-not-ready, retryable, and the event is in the DLQ.',
  in: getEvent('product view', { timestamp: 1700000111000 }),
  respond: { error: 'network' },
  out: [],
  outcome: { status: 'failed', code: 'vendor-not-ready', retryable: true },
};

/**
 * The silent tag rule of pageViewSilent on a page view without data: no tag
 * resolves and the rule suppresses the event, so nothing is sent. A declared
 * skip: an unmet mapping, not a failure.
 */
export const pageViewSilentWithoutData: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A silent rule whose tag mapping finds no data sends nothing: an unmet mapping, not a failure, so the push returns normally.',
  in: { name: 'page view', entity: 'page', action: 'view' },
  mapping: pageViewSilent.mapping,
  out: [],
};
