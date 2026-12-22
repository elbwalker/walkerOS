import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * Default event forwarding - every walkerOS event becomes
 * heap.track(event.name, properties). With no mapping, properties is `{}`.
 */
export const defaultEventForwarding: Flow.StepExample<Partial<Settings>> = {
  title: 'Default track',
  description:
    'A walker event becomes a Heap track call with the event name and empty properties.',
  in: getEvent('product view', { timestamp: 1700000100000 }),
  out: [['window.heap.track', 'product view', {}]],
};

/**
 * Rename + map event properties via rule.data.map.
 * data resolves to { order_id, total, currency } → heap.track('purchase', props).
 */
export const destinationLevelInclude: Flow.StepExample<Partial<Settings>> = {
  title: 'Renamed purchase',
  description:
    'An order complete is renamed to purchase and mapped to Heap track properties such as order_id, total, and currency.',
  in: getEvent('order complete', { timestamp: 1700000101000 }),
  mapping: {
    name: 'purchase',
    data: {
      map: {
        order_id: 'data.id',
        total: ['data.total', 'data.value'],
        currency: { key: 'data.currency', value: 'EUR' },
      },
    },
  },
  out: [
    [
      'window.heap.track',
      'purchase',
      { order_id: '0rd3r1d', total: 467.22, currency: 'EUR' },
    ],
  ],
};

/**
 * Destination-level settings.identify - heap.identify() resolves user.id,
 * then the default heap.track() call fires.
 */
export const destinationLevelIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Destination identify',
  description:
    "With settings.identify set to 'user.id', the destination calls heap.identify before the default track.",
  in: getEvent('page view', { timestamp: 1700000102000 }),
  settings: {
    identify: 'user.id',
  },
  out: [
    ['window.heap.identify', 'us3r'],
    ['window.heap.track', 'page view', {}],
  ],
};

/**
 * Per-event login identify - heap.identify() from user.id + user
 * properties from the same rule. silent: true suppresses the track() call.
 */
export const userLoginIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'User login identify',
  description:
    'A user login identifies the Heap user by user id and adds user properties while skipping the track.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000103000,
    data: { plan: 'premium', company: 'Acme' },
    user: { id: 'us3r' },
  }),
  mapping: {
    silent: true,
    settings: {
      identify: 'user.id',
      userProperties: {
        map: {
          plan: 'data.plan',
          company: 'data.company',
        },
      },
    },
  },
  out: [
    ['window.heap.identify', 'us3r'],
    ['window.heap.addUserProperties', { plan: 'premium', company: 'Acme' }],
  ],
};

/**
 * The login rule of userLoginIdentify on a login without user id, plan and
 * company: no identity and no user property to send, so nothing is called.
 */
export const userLoginWithoutValues: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A user login without user id, plan and company calls nothing: identify has no value and the user properties resolve to no keys.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000109000,
    user: {},
    data: {},
    globals: {},
    context: {},
  }),
  mapping: userLoginIdentify.mapping,
  out: [],
};

/**
 * User logout - heap.resetIdentity(), then heap.clearEventProperties(), so the
 * next person in the browser carries neither. silent: true suppresses the
 * track() call.
 */
export const userLogoutReset: Flow.StepExample<Partial<Settings>> = {
  title: 'User logout reset',
  description:
    'A user logout calls heap.resetIdentity and heap.clearEventProperties, so the next person in the same browser starts anonymous and without the event properties set before.',
  in: createEvent({ name: 'user logout', timestamp: 1700000104000 }),
  mapping: {
    silent: true,
    settings: {
      reset: true,
    },
  },
  out: [['window.heap.resetIdentity'], ['window.heap.clearEventProperties']],
};

/**
 * Event with user properties from mapping - heap.addUserProperties() fires,
 * then the default heap.track() call.
 */
export const eventWithUserProperties: Flow.StepExample<Partial<Settings>> = {
  title: 'User properties on event',
  description:
    'An order fires Heap addUserProperties with last-order fields and then tracks the event.',
  in: getEvent('order complete', {
    timestamp: 1700000105000,
    data: {
      id: '0rd3r1d',
      value: 555,
      currency: 'EUR',
    },
  }),
  mapping: {
    settings: {
      userProperties: {
        map: {
          last_order_value: 'data.value',
          last_order_currency: 'data.currency',
        },
      },
    },
  },
  out: [
    [
      'window.heap.addUserProperties',
      { last_order_value: 555, last_order_currency: 'EUR' },
    ],
    ['window.heap.track', 'order complete', {}],
  ],
};

/**
 * Global event properties - heap.addEventProperties() sets persistent
 * properties on all subsequent events. silent: true on this rule.
 */
export const globalEventProperties: Flow.StepExample<Partial<Settings>> = {
  title: 'Global event properties',
  description:
    'A page view sets persistent Heap event properties so all subsequent events include the page category.',
  in: getEvent('page view', {
    timestamp: 1700000106000,
    data: { id: '/docs/', category: 'docs' },
  }),
  mapping: {
    silent: true,
    settings: {
      eventProperties: {
        map: {
          page_category: 'data.category',
        },
      },
    },
  },
  out: [['window.heap.addEventProperties', { page_category: 'docs' }]],
};

/**
 * Clear, then add - Heap's best practice on each page: the clear runs before
 * the add, so the new event properties stay.
 */
export const clearThenAddEventProperties: Flow.StepExample<Partial<Settings>> =
  {
    title: 'Clear then add event properties',
    description:
      'A page view clears the persistent Heap event properties and then adds the page category, as Heap recommends on every page.',
    in: getEvent('page view', {
      timestamp: 1700000108000,
      data: { id: '/docs/', category: 'docs' },
    }),
    mapping: {
      silent: true,
      settings: {
        clearEventProperties: true,
        eventProperties: { map: { page_category: 'data.category' } },
      },
    },
    out: [
      ['window.heap.clearEventProperties'],
      ['window.heap.addEventProperties', { page_category: 'docs' }],
    ],
  };

/**
 * Consent granted then revoked: the destination loads under the grant, and
 * the revoke calls heap.stopTracking via the on('consent') handler; `out` is
 * the revoke's call. A gated destination never loads under denial, so the
 * stop is a real revocation of an already-granted destination.
 */
export const consentRevokeStopTracking: Flow.StepExample<Partial<Settings>> = {
  title: 'Consent revoked',
  description:
    'With consent: { analytics: true } in the destination config, a revocation of analytics calls heap.stopTracking (heap.js 5) once Heap has loaded. The classic Heap SDK that loadScript loads has no such method: there the destination sets heap.loaded to false, its documented tracking switch.',
  command: 'consent',
  in: { analytics: false },
  out: [['window.heap.stopTracking']],
};

/**
 * Consent granted - on('consent') handler calls heap.startTracking()
 * when one of the required consent keys is granted.
 */
export const consentGrantStartTracking: Flow.StepExample<Partial<Settings>> = {
  title: 'Consent granted',
  description:
    'With consent: { analytics: true } in the destination config, a walker consent grant for analytics calls heap.startTracking where Heap has it (the classic SDK gets heap.loaded set to true).',
  command: 'consent',
  in: { analytics: true },
  config: { consent: { analytics: true } },
  out: [['window.heap.startTracking']],
};

/** A silent rule without settings of its own calls nothing. */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description: 'A rule with silent: true and no settings calls nothing.',
  in: getEvent('page view', { timestamp: 1700000107000 }),
  mapping: { silent: true },
  out: [],
};
