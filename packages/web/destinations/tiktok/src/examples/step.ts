import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Config, Settings } from '../types';

/**
 * Default event forwarding - every walkerOS event becomes a
 * ttq.instance(apiKey).track() call. With no mapping and no
 * destination-level include, the params object is empty. event_id is
 * always passed as the 3rd argument (TikTok dedup between pixel and Events
 * API).
 *
 * NOTE: The raw walkerOS event name "product view" (with space) is NOT a
 * TikTok standard event. Without a mapping.name override, TikTok treats
 * it as a custom event - functional for audience building, no
 * optimization. The next example shows the recommended override.
 */
export const defaultEventForwarding: Flow.StepExample<Partial<Settings>> = {
  title: 'Default track',
  description:
    'Without a mapping the walker event name is forwarded to ttq.instance(apiKey).track with an event_id for TikTok dedup.',
  in: getEvent('product view', { id: '0123456789abcdef' }),
  out: [
    ['window.ttq.instance', 'C4A1B2C3D4E5F6A7B8C9'],
    [
      'window.ttq.instance.track',
      'product view',
      {},
      { event_id: '0123456789abcdef' },
    ],
  ],
};

/**
 * A page view without a rule name is TikTok's Pageview: the pixel's own
 * ttq.instance(apiKey).page(), as TikTok's base code reports it.
 */
export const pageView: Flow.StepExample<Partial<Settings>> = {
  title: 'Page view',
  description:
    "A page view is sent as TikTok's Pageview with ttq.instance(apiKey).page.",
  in: getEvent('page view', { id: '88888888aaaaaaaa' }),
  out: [
    ['window.ttq.instance', 'C4A1B2C3D4E5F6A7B8C9'],
    ['window.ttq.instance.page'],
  ],
};

/**
 * Wildcard ignore - walkerOS's standard way to drop events. The rule
 * matches but does nothing. The destination fires zero SDK calls.
 */
export const wildcardIgnored: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: getEvent('product view'),
  mapping: { ignore: true },
  out: [],
};

/**
 * The canonical TikTok pattern: walkerOS "product view" → TikTok
 * "ViewContent" via mapping.name. mapping.data builds the TikTok-native
 * parameter shape (content_type, content_id, content_name, value,
 * currency). include is explicitly set to [] so prefixed walkerOS
 * properties don't leak onto the call and confuse TikTok's matcher.
 */
export const productViewContent: Flow.StepExample<Partial<Settings>> = {
  title: 'View content',
  description:
    'A product view is renamed to the TikTok ViewContent standard event with content_type, id, value, and currency.',
  in: getEvent('product view', { id: '11111111aaaaaaaa' }),
  mapping: {
    name: 'ViewContent',
    data: {
      map: {
        content_type: { value: 'product' },
        content_id: 'data.id',
        content_name: 'data.name',
        content_category: 'data.category',
        value: 'data.price',
        currency: { key: 'globals.currency', value: 'EUR' },
      },
    },
    include: [],
  },
  out: [
    ['window.ttq.instance', 'C4A1B2C3D4E5F6A7B8C9'],
    [
      'window.ttq.instance.track',
      'ViewContent',
      {
        content_type: 'product',
        content_id: 'ers',
        content_name: 'Everyday Ruck Snack',
        // content_category is absent from the default product view fixture;
        // the mapper skips undefined resolutions.
        value: 420,
        currency: 'EUR', // fallback - default fixture has no globals.currency
      },
      { event_id: '11111111aaaaaaaa' },
    ],
  ],
};

/**
 * Destination-level config.include flattens the walkerOS `data` section
 * into prefixed TikTok event parameters on every push. This is the
 * "dump everything" mode - useful for custom events where TikTok won't
 * do optimization anyway, and no mapping.data is needed.
 */
export const destinationLevelInclude: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Include data',
  description:
    'With config.include set to data, the event data section is flattened into prefixed TikTok event parameters.',
  in: getEvent('product view', { id: '22222222bbbbbbbb' }),
  config: { include: ['data'] },
  out: [
    ['window.ttq.instance', 'C4A1B2C3D4E5F6A7B8C9'],
    [
      'window.ttq.instance.track',
      'product view',
      {
        data_id: 'ers',
        data_name: 'Everyday Ruck Snack',
        data_color: 'black',
        data_size: 'l',
        data_price: 420,
        data_currency: 'EUR',
      },
      { event_id: '22222222bbbbbbbb' },
    ],
  ],
};

/**
 * A rule's include REPLACES the destination-level config.include for the
 * matched rule; the two are not merged.
 */
export const ruleIncludeReplaces: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Rule include overrides',
  description:
    'With config.include set to data, a rule include of globals replaces it, so this event forwards only globals.',
  in: getEvent('order complete', { id: '33333333cccccccc' }),
  config: { include: ['data'] },
  mapping: {
    include: ['globals'],
  },
  out: [
    ['window.ttq.instance', 'C4A1B2C3D4E5F6A7B8C9'],
    [
      'window.ttq.instance.track',
      'order complete',
      {
        globals_pagegroup: 'shop',
      },
      { event_id: '33333333cccccccc' },
    ],
  ],
};

/**
 * Destination-level settings.identify fires on the first push (once the
 * state cache is empty). Advanced Matching parameters (email,
 * phone_number, external_id) are passed to the pixel's identify() unhashed.
 * Subsequent pushes with unchanged values do NOT re-fire identify() -
 * runtime state tracks the last-resolved identity.
 *
 * walkerOS's default user fixture has user.id='us3r' and no email/phone,
 * so the example adds them to the user and maps from there.
 */
export const destinationLevelIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Advanced matching',
  description:
    'With settings.identify mapping email, phone and external id, the first push calls ttq.instance(apiKey).identify for TikTok advanced matching before the page call.',
  in: getEvent('page view', {
    id: '44444444dddddddd',
    user: { id: 'us3r', email: 'user@acme.com', phone: '+14135552671' },
  }),
  settings: {
    identify: {
      map: {
        email: 'user.email',
        phone_number: 'user.phone',
        external_id: 'user.id',
      },
    },
  },
  out: [
    ['window.ttq.instance', 'C4A1B2C3D4E5F6A7B8C9'],
    [
      'window.ttq.instance.identify',
      {
        email: 'user@acme.com',
        phone_number: '+14135552671',
        external_id: 'us3r',
      },
    ],
    ['window.ttq.instance', 'C4A1B2C3D4E5F6A7B8C9'],
    ['window.ttq.instance.page'],
  ],
};

/**
 * User signup → CompleteRegistration standard event with per-event
 * identify. The user just provided their email + phone, so this is the
 * moment to fire Advanced Matching for this session. The per-event
 * identify overrides any destination-level identify for this one push.
 */
export const userSignupCompleteRegistration: Flow.StepExample<
  Partial<Settings>
> = {
  title: 'Complete registration',
  description:
    'A user signup fires ttq.instance(apiKey).identify for advanced matching and then tracks CompleteRegistration.',
  in: getEvent('user signup', {
    id: '55555555eeeeeeee',
    user: {
      id: 'new-user-123',
      email: 'new@acme.com',
      phone: '+14135551234',
    },
  }),
  mapping: {
    name: 'CompleteRegistration',
    include: [],
    data: {
      map: {
        content_type: { value: 'product' },
      },
    },
    settings: {
      identify: {
        map: {
          email: 'user.email',
          phone_number: 'user.phone',
          external_id: 'user.id',
        },
      },
    },
  },
  out: [
    ['window.ttq.instance', 'C4A1B2C3D4E5F6A7B8C9'],
    [
      'window.ttq.instance.identify',
      {
        email: 'new@acme.com',
        phone_number: '+14135551234',
        external_id: 'new-user-123',
      },
    ],
    ['window.ttq.instance', 'C4A1B2C3D4E5F6A7B8C9'],
    [
      'window.ttq.instance.track',
      'CompleteRegistration',
      {
        content_type: 'product',
      },
      { event_id: '55555555eeeeeeee' },
    ],
  ],
};

/**
 * Multi-product order → Purchase standard event. The canonical
 * TikTok ecommerce pattern:
 *  - mapping.name flips the walkerOS event to TikTok's rigid taxonomy
 *  - mapping.data builds the TikTok-native parameter shape
 *  - loop iterates event.nested to produce the `contents` array, one
 *    entry per product
 *  - { key, value: 'EUR' } provides a currency fallback if data.currency
 *    is absent (here data.currency is 'EUR' so the key wins)
 *
 * The default "order complete" fixture has 3 nested entries: two
 * products (ers, cc) and one gift (Surprise - no id, no price).
 */
export const orderCompletePurchase: Flow.StepExample<Partial<Settings>> = {
  title: 'Purchase',
  description:
    'A completed order is mapped to TikTok Purchase with value, currency, and nested product contents.',
  in: getEvent('order complete', { id: '66666666ffffffff' }),
  mapping: {
    name: 'Purchase',
    data: {
      map: {
        content_type: { value: 'product' },
        value: 'data.value',
        currency: { key: 'data.currency', value: 'EUR' },
        order_id: 'data.id',
        contents: {
          loop: [
            'nested',
            {
              map: {
                content_id: 'data.id',
                content_name: 'data.name',
                quantity: { key: 'data.quantity', value: 1 },
                price: 'data.price',
              },
            },
          ],
        },
      },
    },
    include: [],
  },
  out: [
    ['window.ttq.instance', 'C4A1B2C3D4E5F6A7B8C9'],
    [
      'window.ttq.instance.track',
      'Purchase',
      {
        content_type: 'product',
        value: 462,
        currency: 'EUR',
        order_id: '0rd3r1d',
        contents: [
          {
            content_id: 'ers',
            content_name: 'Everyday Ruck Snack',
            quantity: 1, // fallback - fixture has no data.quantity
            price: 420,
          },
          {
            content_id: 'cc',
            content_name: 'Cool Cap',
            quantity: 1,
            price: 42,
          },
          {
            // gift entry - { name: 'Surprise' }, no id and no price.
            // walkerOS map skips keys whose resolved value is undefined.
            content_name: 'Surprise',
            quantity: 1,
          },
        ],
      },
      { event_id: '66666666ffffffff' },
    ],
  ],
};

/**
 * Search → TikTok Search standard event. Minimal example that shows how
 * a walkerOS search event flips through mapping.name with a single
 * mapping.data field (the query string).
 */
export const searchSubmitSearch: Flow.StepExample<Partial<Settings>> = {
  title: 'Search',
  description:
    'A search submit fires TikTok Search with the query field mapped from event data.',
  in: createEvent({
    name: 'search submit',
    id: '777777770000aaaa',
    data: {
      term: 'hiking backpack',
    },
  }),
  mapping: {
    name: 'Search',
    data: {
      map: {
        query: 'data.term',
      },
    },
    include: [],
  },
  out: [
    ['window.ttq.instance', 'C4A1B2C3D4E5F6A7B8C9'],
    [
      'window.ttq.instance.track',
      'Search',
      {
        query: 'hiking backpack',
      },
      { event_id: '777777770000aaaa' },
    ],
  ],
};

/**
 * Consent granted → ttq.grantConsent(), TikTok's consent mode. The
 * destination checks the consent keys declared in config.consent (here
 * "marketing" - TikTok is an ad platform, not analytics).
 *
 * Uses the canonical StepExample.command='consent' pattern: the test
 * runner dispatches via elb('walker consent', in) instead of pushing
 * an event.
 */
export const consentGrant: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Consent granted',
  description:
    'With config.consent set to marketing, a walker consent grant for marketing calls ttq.grantConsent, so the Pixel sends its reports, the ones it held included.',
  command: 'consent',
  in: { marketing: true },
  config: { consent: { marketing: true } },
  out: [['window.ttq.grantConsent']],
};

/**
 * Consent revoked → ttq.holdConsent(): the Pixel holds its own reports
 * until a later grant, and nothing is deleted at TikTok.
 */
export const consentRevoke: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Consent revoked',
  description:
    'With config.consent set to marketing, a walker consent revoke for marketing calls ttq.holdConsent, so the Pixel holds its own reports until a later grant.',
  command: 'consent',
  in: { marketing: false },
  config: { consent: { marketing: true } },
  out: [['window.ttq.holdConsent']],
};

/**
 * Consent revoked with settings.deleteOnRevoke → ttq.revokeConsent(): the
 * Pixel stops, drops what it held and TikTok deletes the person's earlier
 * website data.
 */
export const consentRevokeDeletes: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  public: false,
  description:
    "With config.consent set to marketing and settings.deleteOnRevoke, a walker consent revoke for marketing calls ttq.revokeConsent, which also deletes the person's earlier website data at TikTok.",
  command: 'consent',
  in: { marketing: false },
  settings: { deleteOnRevoke: true },
  config: { consent: { marketing: true } },
  out: [['window.ttq.revokeConsent']],
};

/** A silent rule sends no track call. */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description: 'A rule with silent: true sends no track call.',
  in: getEvent('page view', { timestamp: 1700000600000 }),
  mapping: { silent: true },
  out: [],
};

/**
 * A silent rule that only sets an identity, on an event with no email, phone
 * or id: nothing resolves and the rule suppresses the track, so nothing is
 * sent. A declared skip: an unmet mapping, not a failure.
 */
export const silentIdentifyWithoutData: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A silent rule whose identify mapping finds no email, phone or id sends nothing: an unmet mapping, not a failure, so the push returns normally.',
  in: { name: 'user identify', entity: 'user', action: 'identify' },
  mapping: {
    silent: true,
    settings: {
      identify: {
        map: {
          email: 'user.email',
          phone_number: 'user.phone',
          external_id: 'user.id',
        },
      },
    },
  },
  out: [],
};
