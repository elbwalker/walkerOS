import type { Flow } from '@walkeros/core';
import type { Settings } from '../types';
import { createEvent, getEvent } from '@walkeros/core';

/**
 * API server destination step examples.
 *
 * At push time, the destination calls `env.sendServer(url, body, options)`
 * where `url` is the configured endpoint, `body` is the JSON-stringified
 * event data (or mapped data), and `options` carries headers/method/timeout.
 *
 * Each `out` tuple is `['sendServer', url, body, options]` mirroring the real
 * call signature. The test fixture injects the configured settings per example.
 */
const URL = 'https://api.example.com/events';

export const fullEvent: Flow.StepExample = {
  title: 'Forward event data',
  description:
    'A page view is POSTed to the configured endpoint with the event data serialized as the JSON body.',
  in: getEvent('page view', {
    timestamp: 1700000800000,
    data: { id: '/docs', title: 'Docs' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    data: 'data',
  },
  out: [
    [
      'sendServer',
      URL,
      JSON.stringify({
        id: '/docs',
        title: 'Docs',
      }),
      { headers: undefined, method: undefined, timeout: undefined },
    ],
  ],
};

export const customHeaders: Flow.StepExample<Partial<Settings>> = {
  title: 'Custom headers',
  description:
    'A form submission is sent to the API with the request headers from settings.headers, here { "X-API-Key": "YOUR_API_KEY" } for authentication.',
  in: createEvent({
    name: 'form submit',
    timestamp: 1700000801000,
    data: { id: 'contact-form', name: 'contact' },
    source: { type: 'express', platform: 'server' },
  }),
  settings: { headers: { 'X-API-Key': 'YOUR_API_KEY' } },
  mapping: {
    data: 'data',
  },
  out: [
    [
      'sendServer',
      URL,
      JSON.stringify({
        id: 'contact-form',
        name: 'contact',
      }),
      {
        headers: { 'X-API-Key': 'YOUR_API_KEY' },
        method: undefined,
        timeout: undefined,
      },
    ],
  ],
};

export const customTransform: Flow.StepExample = {
  title: 'Custom payload',
  description:
    'An order event is reshaped via a data mapping into a custom JSON payload with renamed fields for the API.',
  in: getEvent('order complete', {
    timestamp: 1700000802000,
    data: { id: 'ORD-500', value: 199.99, currency: 'USD' },
    user: { id: 'buyer-42' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    data: {
      map: {
        order_id: 'data.id',
        amount: 'data.value',
        currency: 'data.currency',
        customer_id: 'user.id',
        event_type: 'name',
      },
    },
  },
  out: [
    [
      'sendServer',
      URL,
      JSON.stringify({
        order_id: 'ORD-500',
        amount: 199.99,
        currency: 'USD',
        customer_id: 'buyer-42',
        event_type: 'order complete',
      }),
      { headers: undefined, method: undefined, timeout: undefined },
    ],
  ],
};

/** A silent rule sends nothing to the endpoint. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no request to the endpoint.',
  in: getEvent('page view', { timestamp: 1700000802000 }),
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
 * The data rule of fullEvent on an event without data: it resolves to
 * nothing, so no request is sent. A declared skip: an unmet mapping, not a
 * failure.
 */
export const pageViewWithoutData: Flow.StepExample = {
  public: false,
  description:
    'A data mapping that finds no data sends nothing, never the whole event: an unmet mapping, not a failure, so the push returns normally.',
  in: { name: 'page view', entity: 'page', action: 'view' },
  mapping: fullEvent.mapping,
  out: [],
};

/**
 * The data rule of customHeaders on an event without data: it resolves to
 * nothing, so no request is sent. A declared skip: an unmet mapping, not a
 * failure.
 */
export const formSubmitWithoutData: Flow.StepExample = {
  public: false,
  description:
    'A data mapping that finds no data sends nothing, never the whole event: an unmet mapping, not a failure, so the push returns normally.',
  in: { name: 'form submit', entity: 'form', action: 'submit' },
  mapping: customHeaders.mapping,
  out: [],
};
