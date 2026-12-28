import type { Flow } from '@walkeros/core';
import type { Rule } from '../types';
import { createEvent, getEvent } from '@walkeros/core';

const contact = {
  map: {
    email: 'data.email',
    properties: { map: { firstname: 'data.firstname' } },
  },
};

const leadRule: Rule = {
  data: { map: { form_name: 'data.type' } },
  settings: { eventName: 'lead_sent', identify: contact },
};

const contactRule: Rule = { silent: true, settings: { identify: contact } };

const john = { email: 'john@shop.example', firstname: 'John' };

export const pageView: Flow.StepExample = {
  title: 'Page view of a route',
  description:
    'A page view of another address than the last one, such as a route in a single-page app, is counted without a mapping rule. The first page is counted by the tracking code itself.',
  in: getEvent('page view', {
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://www.example.com/docs/?q=1',
    },
  }),
  out: [
    ['window._hsq.push', ['setPath', '/docs/?q=1']],
    ['window._hsq.push', ['trackPageView']],
  ],
};

export const lead: Flow.StepExample = {
  title: 'Lead with its contact',
  description:
    'A form submit is sent as the custom event lead_sent, and HubSpot updates the contact with that email or creates it.',
  in: getEvent('form submit', { data: { ...john, type: 'contact' } }),
  mapping: leadRule,
  out: [
    ['window._hsq.push', ['identify', john]],
    [
      'window._hsq.push',
      [
        'trackCustomBehavioralEvent',
        {
          name: 'pe12345678_lead_sent',
          properties: { form_name: 'contact' },
        },
      ],
    ],
  ],
};

export const contactOnly: Flow.StepExample = {
  title: 'Contact without a custom event',
  description:
    'With silent: true only the contact is sent, for accounts without custom events. It leaves with a page view, because HubSpot sends no contact alone.',
  in: getEvent('form submit', { data: john }),
  mapping: contactRule,
  out: [
    ['window._hsq.push', ['identify', john]],
    ['window._hsq.push', ['trackPageView']],
  ],
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'A completed order is sent as the custom event purchase_completed, every value as text under the property names the account defines.',
  in: getEvent('order complete'),
  mapping: {
    settings: { eventName: 'purchase_completed' },
    data: {
      map: {
        order_id: 'data.id',
        amount: 'data.value',
        currency: 'data.currency',
      },
    },
  },
  out: [
    [
      'window._hsq.push',
      [
        'trackCustomBehavioralEvent',
        {
          name: 'pe12345678_purchase_completed',
          properties: { order_id: '0rd3r1d', amount: '462', currency: 'EUR' },
        },
      ],
    ],
  ],
};

export const defaultName: Flow.StepExample = {
  title: 'Default event name',
  description:
    'A rule without an eventName sends the walkerOS event name with underscores, as the server destination does.',
  in: getEvent('product view'),
  mapping: { data: { map: { product_name: 'data.name' } } },
  out: [
    [
      'window._hsq.push',
      [
        'trackCustomBehavioralEvent',
        {
          name: 'pe12345678_product_view',
          properties: { product_name: 'Everyday Ruck Snack' },
        },
      ],
    ],
  ],
};

export const keyPage: Flow.StepExample = {
  title: 'Page view as a custom event',
  description:
    'A page view whose rule names an event is counted as a page view and sent as that event, here for the pricing page only.',
  in: getEvent('page view', {
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://www.example.com/pricing/',
    },
  }),
  mapping: {
    condition: (_, { event }) => !!event.source?.url?.includes('/pricing/'),
    settings: { eventName: 'pricing_viewed' },
  } satisfies Rule,
  out: [
    ['window._hsq.push', ['setPath', '/pricing/']],
    ['window._hsq.push', ['trackPageView']],
    [
      'window._hsq.push',
      [
        'trackCustomBehavioralEvent',
        { name: 'pe12345678_pricing_viewed', properties: {} },
      ],
    ],
  ],
};

export const unmappedEvent: Flow.StepExample = {
  public: false,
  description:
    'An event no rule maps is not sent: HubSpot takes any name without an answer and stores only the events its account defines.',
  in: getEvent('product add'),
  out: [],
};

export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A silent rule without an email sends nothing.',
  in: createEvent({
    name: 'form submit',
    data: {},
    user: {},
    globals: {},
    context: {},
  }),
  mapping: contactRule,
  out: [],
};

export const guest: Flow.StepExample = {
  public: false,
  description: 'A form without an email is sent as an event without a contact.',
  in: getEvent('form submit', { data: { type: 'contact', email: '' } }),
  mapping: leadRule,
  out: [
    [
      'window._hsq.push',
      [
        'trackCustomBehavioralEvent',
        { name: 'pe12345678_lead_sent', properties: { form_name: 'contact' } },
      ],
    ],
  ],
};

export const values: Flow.StepExample = {
  public: false,
  description:
    'The number 0 and false are sent as text, because the tracking code would send them empty. A missing value makes no property.',
  in: createEvent({
    name: 'order complete',
    data: { value: 0, vip: false, coupon: null, tags: ['a', 'b'] },
  }),
  mapping: {
    settings: { eventName: 'purchase_completed' },
    data: {
      map: {
        amount: 'data.value',
        vip: 'data.vip',
        coupon: 'data.coupon',
        tags: 'data.tags',
      },
    },
  },
  out: [
    [
      'window._hsq.push',
      [
        'trackCustomBehavioralEvent',
        {
          name: 'pe12345678_purchase_completed',
          properties: { amount: '0', vip: 'false', tags: 'a,b' },
        },
      ],
    ],
  ],
};

export const consentRevoke: Flow.StepExample = {
  public: false,
  description:
    'For a destination with config.consent { marketing: true }, revoking marketing tells HubSpot, which then sends nothing and deletes its cookies.',
  command: 'consent',
  in: { marketing: false },
  config: { consent: { marketing: true } },
  out: [
    [
      'window._hsp.push',
      [
        'setHubSpotConsent',
        { analytics: false, advertisement: false, functionality: false },
      ],
    ],
    ['window._hsq.push', ['doNotTrack']],
  ],
};
