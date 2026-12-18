import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * Default event forwarding -- every walkerOS event becomes Hotjar.event(name).
 * No mapping rule; the destination's default push behavior fires.
 */
export const defaultEventForwarding: Flow.StepExample<Partial<Settings>> = {
  title: 'Default event',
  description:
    'A walker event becomes a Hotjar.event call with the event name as the custom Hotjar event.',
  in: getEvent('product view', { timestamp: 1700000100000 }),
  out: [['hotjar.event', 'product view']],
};

/**
 * Wildcard ignore pattern -- suppresses noisy events.
 * The destination must produce zero calls.
 */
export const wildcardIgnored: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: createEvent({ name: 'debug noise', timestamp: 1700000101000 }),
  mapping: { ignore: true },
  out: [],
};

/**
 * Renamed event via mapping.name -- order complete becomes completed_purchase.
 */
export const renamedEvent: Flow.StepExample<Partial<Settings>> = {
  title: 'Renamed event',
  description:
    'A mapping renames the event so the Hotjar custom event uses a canonical name like completed_purchase.',
  in: getEvent('order complete', { timestamp: 1700000102000 }),
  mapping: {
    name: 'completed_purchase',
  },
  out: [['hotjar.event', 'completed_purchase']],
};

/**
 * Per-event identity via mapping.settings.identify.
 * Resolves { userId, ...attributes } -> Hotjar.identify(userId, attributes).
 * Identify fires before event per Hotjar's guidance.
 */
export const userLoginIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'User login identify',
  description:
    'A user login fires Hotjar.identify with userId and attributes before firing the event.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000103000,
    data: { plan: 'premium' },
    user: { id: 'u-123' },
  }),
  mapping: {
    settings: {
      identify: {
        map: {
          userId: 'user.id',
          plan: 'data.plan',
        },
      },
    },
  },
  out: [
    ['hotjar.identify', 'u-123', { plan: 'premium' }],
    ['hotjar.event', 'user login'],
  ],
};

/**
 * Attributes without a user id: Hotjar.identify(null, attributes) attaches
 * them to the visitor's Hotjar ID.
 */
export const anonymousAttributesIdentify: Flow.StepExample<Partial<Settings>> =
  {
    title: 'Anonymous attributes',
    description:
      "An identify mapping without a userId calls Hotjar.identify with null, so the attributes attach to the visitor's Hotjar ID; such attributes must hold no personal data.",
    in: createEvent({
      name: 'page view',
      timestamp: 1700000108000,
      data: { variant: 'b' },
    }),
    mapping: {
      settings: {
        identify: { map: { variant: 'data.variant' } },
      },
    },
    out: [
      ['hotjar.identify', null, { variant: 'b' }],
      ['hotjar.event', 'page view'],
    ],
  };

/**
 * A name outside Hotjar's documented characters is sent as mapped, with one
 * WARN naming the rule.
 */
export const eventNameOutsideCharset: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    "A name outside Hotjar's documented characters (letters, digits, spaces, _ - . : /, at most 250) is sent unchanged, with one WARN.",
  in: createEvent({ name: 'form submit', timestamp: 1700000109000 }),
  mapping: { name: 'form submit (newsletter)' },
  out: [['hotjar.event', 'form submit (newsletter)']],
};

/**
 * Destination-level settings.identify -- fires on every push.
 * Hotjar recommends calling identify() on every page load.
 */
export const destinationLevelIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Destination identify',
  description:
    "With settings.identify mapping userId to 'user.id', the destination calls Hotjar.identify on every push, as Hotjar recommends, before the event.",
  in: getEvent('page view', { timestamp: 1700000104000 }),
  settings: {
    identify: {
      map: {
        userId: 'user.id',
      },
    },
  },
  out: [
    ['hotjar.identify', 'us3r', {}],
    ['hotjar.event', 'page view'],
  ],
};

/**
 * SPA state change -- stateChange mapping resolves to path string.
 * silent=true suppresses the default Hotjar.event() call.
 */
export const pageViewStateChange: Flow.StepExample<Partial<Settings>> = {
  title: 'State change',
  description:
    'An SPA navigation fires Hotjar.stateChange with the new path instead of a Hotjar custom event.',
  in: getEvent('page view', { timestamp: 1700000105000 }),
  mapping: {
    silent: true,
    settings: {
      stateChange: 'data.id',
    },
  },
  out: [['hotjar.stateChange', '/docs/']],
};

/**
 * Combined features -- identify + renamed event on the same push.
 * Execution order: identify -> event.
 */
export const combinedFeatures: Flow.StepExample<Partial<Settings>> = {
  title: 'Combined features',
  description:
    'A purchase fires Hotjar.identify then the renamed custom event in the canonical execution order.',
  in: getEvent('order complete', { timestamp: 1700000106000 }),
  mapping: {
    name: 'completed_purchase',
    settings: {
      identify: { map: { userId: 'user.id' } },
    },
  },
  out: [
    ['hotjar.identify', 'us3r', {}],
    ['hotjar.event', 'completed_purchase'],
  ],
};

/**
 * mapping.silent -- suppresses the default Hotjar.event() call. No other
 * settings active, so the destination produces zero calls.
 */
export const pageViewSilent: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: getEvent('page view', { timestamp: 1700000107000 }),
  mapping: {
    silent: true,
  },
  out: [],
};

/**
 * The silent stateChange rule of pageViewStateChange on a page view without
 * data: no path resolves and the rule suppresses the event, so nothing is
 * sent. A declared skip: an unmet mapping, not a failure.
 */
export const pageViewStateChangeWithoutData: Flow.StepExample<
  Partial<Settings>
> = {
  public: false,
  description:
    'A silent rule whose stateChange mapping finds no path sends nothing: an unmet mapping, not a failure, so the push returns normally.',
  in: { name: 'page view', entity: 'page', action: 'view' },
  mapping: pageViewStateChange.mapping,
  out: [],
};
