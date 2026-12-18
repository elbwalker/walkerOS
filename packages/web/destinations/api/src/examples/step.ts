import type { Flow, WalkerOS } from '@walkeros/core';
import { getEvent } from '@walkeros/core';

/**
 * API web destination step examples.
 *
 * At push time, the destination calls `env.sendWeb(url, body, options)` where
 * `url` is the configured endpoint, `body` is the JSON-stringified event data
 * (or mapped data), and `options` carries headers/method/transport, with
 * credentials/referrerPolicy for fetch.
 *
 * Each `out` tuple is `['sendWeb', url, body, options]` mirroring the real
 * call signature. The test fixture pins the settings.url used below.
 */
const URL = 'https://api.example.com/events';

// The destination emits a W3C `traceparent` for any event carrying both a
// `source.trace` and an `id`, so the expected `out` headers derive from the
// same input event the example pushes.
const traceparent = (event: WalkerOS.Event): string =>
  `00-${event.source.trace}-${event.id}-01`;

const entityActionEvent = getEvent('entity action', {
  timestamp: 1700000500000,
});

export const entityAction: Flow.StepExample = {
  title: 'Entity action',
  description:
    'A generic entity action event is forwarded to the configured API endpoint with the mapped data JSON body.',
  in: entityActionEvent,
  mapping: {
    data: 'data',
  },
  out: [
    [
      'sendWeb',
      URL,
      JSON.stringify({
        string: 'foo',
        number: 1,
        boolean: true,
        array: [0, 'text', false],
      }),
      {
        headers: { traceparent: traceparent(entityActionEvent) },
        method: undefined,
        transport: 'fetch',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      },
    ],
  ],
};

const pageViewEvent = getEvent('page view', { timestamp: 1700000501000 });

export const pageView: Flow.StepExample = {
  title: 'Page view',
  description:
    'A page view is POSTed to the configured API endpoint with the event data section as the JSON body.',
  in: pageViewEvent,
  mapping: {
    data: 'data',
  },
  out: [
    [
      'sendWeb',
      URL,
      JSON.stringify({
        id: '/docs/',
        title: 'walkerOS documentation',
        referrer: 'https://www.walkeros.io/',
        domain: 'www.example.com',
        search: '?foo=bar',
        hash: '#hash',
      }),
      {
        headers: { traceparent: traceparent(pageViewEvent) },
        method: undefined,
        transport: 'fetch',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      },
    ],
  ],
};

const orderCompleteEvent = getEvent('order complete', {
  timestamp: 1700000502000,
});

export const customTransform: Flow.StepExample = {
  title: 'Custom payload',
  description:
    'An order event is reshaped via a data mapping into a custom JSON body for the API endpoint.',
  in: orderCompleteEvent,
  mapping: {
    data: {
      map: {
        order_id: 'data.id',
        amount: 'data.value',
        tax: 'data.tax',
        shipping_cost: 'data.shipping',
        currency: 'data.currency',
        event_name: 'name',
        user_id: 'user.id',
      },
    },
  },
  out: [
    [
      'sendWeb',
      URL,
      JSON.stringify({
        order_id: '0rd3r1d',
        amount: 462,
        tax: 73.76,
        shipping_cost: 5.22,
        currency: 'EUR',
        event_name: 'order complete',
        user_id: 'us3r',
      }),
      {
        headers: { traceparent: traceparent(orderCompleteEvent) },
        method: undefined,
        transport: 'fetch',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      },
    ],
  ],
};

/** A silent rule sends no request. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no request.',
  in: getEvent('page view', { timestamp: 1700000502000 }),
  mapping: { silent: true },
  out: [],
};

/** A data mapping that resolves to nothing sends no request, never the whole event. */
export const consentGatedDataDenied: Flow.StepExample = {
  public: false,
  description:
    'A data mapping that resolves to nothing writes nothing: its only value waits for marketing consent.',
  in: getEvent('product view', {
    consent: { functional: true },
    user: { email: 'person@example.com' },
  }),
  mapping: {
    data: {
      map: { email: { key: 'user.email', consent: { marketing: true } } },
    },
  },
  out: [],
};

/**
 * The data rule of entityAction on an event without data: it resolves to
 * nothing, so no request is sent. A declared skip: an unmet mapping, not a
 * failure.
 */
export const entityActionWithoutData: Flow.StepExample = {
  public: false,
  description:
    'A data mapping that finds no data sends nothing, never the whole event: an unmet mapping, not a failure, so the push returns normally.',
  in: { name: 'entity action', entity: 'entity', action: 'action' },
  mapping: entityAction.mapping,
  out: [],
};

/**
 * The data rule of pageView on an event without data: it resolves to nothing,
 * so no request is sent. A declared skip: an unmet mapping, not a failure.
 */
export const pageViewWithoutData: Flow.StepExample = {
  public: false,
  description:
    'A data mapping that finds no data sends nothing, never the whole event: an unmet mapping, not a failure, so the push returns normally.',
  in: { name: 'page view', entity: 'page', action: 'view' },
  mapping: pageView.mapping,
  out: [],
};
