import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * Slack server destination operates in two modes:
 *
 * 1. Web API mode - calls the injected `env.slackClient` SDK methods
 *    (`chat.postMessage`, `chat.postEphemeral`, `conversations.open`).
 *    Captured as `[callable, args]` with dotted callable names such as
 *    `'slackClient.chat.postMessage'`.
 *
 * 2. Webhook mode - calls `env.sendServer(url, JSON.stringify(body), options)`.
 *    Captured as `['sendServer', url, bodyAsString, options]` where
 *    `bodyAsString` is the already-stringified JSON body. Key insertion order
 *    in the source object matters for string equality.
 *
 * A single push may emit multiple calls (e.g. a DM opens a conversation
 * then posts to the returned channel id), so every `out` is wrapped as
 * `[[callable, ...args], ...]`.
 */

/** Web API mode: a bot token, no webhook. */
const webApi: Partial<Settings> = { token: 'xoxb-example' };

/**
 * Purchase notification -- Web API mode, channel from mapping override,
 * text template interpolated against event.data.
 */
export const purchaseAlert: Flow.StepExample<Partial<Settings>> = {
  title: 'Purchase alert',
  description:
    'A completed order posts a templated message to a sales channel via the Slack Web API.',
  in: getEvent('order complete', {
    timestamp: 1700000100000,
    data: {
      id: 'ORD-500',
      value: 299.99,
      currency: 'EUR',
      product: 'Pro Plan',
    },
    user: { id: 'buyer-42' },
  }),
  settings: webApi,
  mapping: {
    settings: {
      channel: '#sales',
      text: ':moneybag: New order: ${data.id} - ${data.value} ${data.currency}',
    },
  },
  out: [
    [
      'slackClient.chat.postMessage',
      {
        channel: '#sales',
        text: ':moneybag: New order: ORD-500 - 299.99 EUR',
        unfurl_links: false,
        unfurl_media: false,
        mrkdwn: true,
      },
    ],
  ],
};

/**
 * Error alert -- routes to a different channel via mapping override.
 */
export const errorAlert: Flow.StepExample<Partial<Settings>> = {
  title: 'Error alert',
  description:
    'An error event posts a critical alert to an engineering channel using a mapping-level channel override.',
  in: createEvent({
    name: 'error occur',
    timestamp: 1700000200000,
    data: {
      message: 'Payment gateway timeout',
      code: 'PGW_TIMEOUT',
      severity: 'critical',
    },
  }),
  settings: webApi,
  mapping: {
    settings: {
      channel: '#engineering-alerts',
      text: ':rotating_light: Error: ${data.message}',
    },
  },
  out: [
    [
      'slackClient.chat.postMessage',
      {
        channel: '#engineering-alerts',
        text: ':rotating_light: Error: Payment gateway timeout',
        unfurl_links: false,
        unfurl_media: false,
        mrkdwn: true,
      },
    ],
  ],
};

/**
 * Welcome DM -- conversations.open(users) -> chat.postMessage(channel: D-id).
 */
export const welcomeDM: Flow.StepExample<Partial<Settings>> = {
  title: 'Welcome DM',
  description:
    'A user signup opens a DM with the fixed Slack user U-NEW-USER set in the rule (user is not read from the event) and posts a welcome message with the selected plan.',
  in: createEvent({
    name: 'user signup',
    timestamp: 1700000300000,
    data: { plan: 'enterprise' },
    user: { id: 'U-NEW-USER' },
  }),
  settings: webApi,
  mapping: {
    settings: {
      dm: true,
      user: 'U-NEW-USER',
      text: ':wave: Welcome aboard! You signed up for the ${data.plan} plan.',
    },
  },
  out: [
    ['slackClient.conversations.open', { users: 'U-NEW-USER' }],
    [
      'slackClient.chat.postMessage',
      {
        channel: 'D-MOCK-DM',
        text: ':wave: Welcome aboard! You signed up for the enterprise plan.',
        unfurl_links: false,
        unfurl_media: false,
        mrkdwn: true,
      },
    ],
  ],
};

/**
 * Threaded checkout step -- thread_ts override puts the reply into a thread.
 */
export const threadedCheckoutStep: Flow.StepExample<Partial<Settings>> = {
  title: 'Threaded reply',
  description:
    'A checkout shipping step posts as a threaded reply under the fixed thread_ts set in the rule, broadcast to the channel.',
  in: getEvent('checkout shipping', {
    timestamp: 1700000400000,
    data: {
      shippingMethod: 'express',
      step: 2,
      sessionTs: '1700000000.000050',
    },
  }),
  settings: webApi,
  mapping: {
    settings: {
      channel: '#sales',
      text: 'Checkout step: ${data.step}',
      threadTs: '1700000000.000050',
      replyBroadcast: true,
    },
  },
  out: [
    [
      'slackClient.chat.postMessage',
      {
        channel: '#sales',
        text: 'Checkout step: 2',
        unfurl_links: false,
        unfurl_media: false,
        mrkdwn: true,
        thread_ts: '1700000000.000050',
        reply_broadcast: true,
      },
    ],
  ],
};

/**
 * Ephemeral message -- visible to one user in the target channel.
 */
export const ephemeralMessage: Flow.StepExample<Partial<Settings>> = {
  title: 'Ephemeral message',
  description:
    'A quota warning posts an ephemeral Slack message visible only to a target admin user.',
  in: createEvent({
    name: 'quota warning',
    timestamp: 1700000500000,
    data: { remaining: 5 },
  }),
  settings: webApi,
  mapping: {
    settings: {
      channel: '#admin',
      ephemeral: true,
      user: 'U-ADMIN-1',
      text: 'Heads up: ${data.remaining} requests remaining',
    },
  },
  out: [
    [
      'slackClient.chat.postEphemeral',
      {
        channel: '#admin',
        text: 'Heads up: 5 requests remaining',
        unfurl_links: false,
        unfurl_media: false,
        mrkdwn: true,
        user: 'U-ADMIN-1',
      },
    ],
  ],
};

/**
 * Default blocks -- no custom text/blocks, destination auto-generates a
 * Block Kit message from the event data.
 */
export const defaultBlocks: Flow.StepExample<Partial<Settings>> = {
  title: 'Default blocks',
  description:
    'With no custom text the destination auto-generates a Block Kit message from event data and source.',
  in: createEvent({
    name: 'lead submit',
    timestamp: 1700000600000,
    data: { name: 'Acme', email: 'sales@acme.test' },
    source: { type: 'crm', platform: 'server' },
  }),
  settings: webApi,
  mapping: {
    settings: {
      channel: '#growth',
    },
  },
  out: [
    [
      'slackClient.chat.postMessage',
      {
        channel: '#growth',
        text: 'lead submit',
        blocks: [
          {
            type: 'header',
            text: { type: 'plain_text', text: 'lead submit' },
          },
          {
            type: 'section',
            fields: [
              { type: 'mrkdwn', text: '*name:*\nAcme', verbatim: true },
              {
                type: 'mrkdwn',
                text: '*email:*\nsales@acme.test',
                verbatim: true,
              },
            ],
          },
          {
            type: 'context',
            elements: [{ type: 'mrkdwn', text: 'Source: crm' }],
          },
        ],
        unfurl_links: false,
        unfurl_media: false,
        mrkdwn: true,
      },
    ],
  ],
};

/** A rule's data mapping chooses the fields of the default message. */
export const defaultBlocksMappedData: Flow.StepExample<Partial<Settings>> = {
  title: 'Default blocks from mapped data',
  description:
    'A rule data mapping picks the fields of the auto-generated message: only name is posted, the email stays out.',
  in: createEvent({
    name: 'lead submit',
    timestamp: 1700000610000,
    data: { name: 'Acme', email: 'sales@acme.test' },
    source: { type: 'crm', platform: 'server' },
  }),
  settings: webApi,
  mapping: {
    data: { map: { name: 'data.name' } },
    settings: { channel: '#growth' },
  },
  out: [
    [
      'slackClient.chat.postMessage',
      {
        channel: '#growth',
        text: 'lead submit',
        blocks: [
          {
            type: 'header',
            text: { type: 'plain_text', text: 'lead submit' },
          },
          {
            type: 'section',
            fields: [{ type: 'mrkdwn', text: '*name:*\nAcme', verbatim: true }],
          },
          {
            type: 'context',
            elements: [{ type: 'mrkdwn', text: 'Source: crm' }],
          },
        ],
        unfurl_links: false,
        unfurl_media: false,
        mrkdwn: true,
      },
    ],
  ],
};

/**
 * Webhook mode -- no token, just webhookUrl. The destination calls
 * `env.sendServer(url, JSON.stringify(body))`. Channel is baked into the
 * URL by Slack.
 */
export const deployNotification: Flow.StepExample<Partial<Settings>> = {
  title: 'Webhook deploy',
  description:
    'With settings.webhookUrl instead of a token, the destination posts the rendered message body to that incoming webhook.',
  in: createEvent({
    name: 'deploy complete',
    timestamp: 1700000700000,
    data: { version: '1.4.2', environment: 'prod' },
  }),
  settings: {
    token: undefined,
    webhookUrl: 'https://hooks.slack.com/services/T00/B00/xxx',
  },
  mapping: {
    settings: {
      text: ':rocket: Deployment complete: ${data.version} to ${data.environment}',
    },
  },
  out: [
    [
      'sendServer',
      'https://hooks.slack.com/services/T00/B00/xxx',
      JSON.stringify({
        text: ':rocket: Deployment complete: 1.4.2 to prod',
        unfurl_links: false,
        unfurl_media: false,
        mrkdwn: true,
      }),
      {},
    ],
  ],
};

/** The quick start's message: an order as the default blocks, by webhook. */
export const webhookOrder: Flow.StepExample<Partial<Settings>> = {
  title: 'Webhook order',
  description:
    'With only the webhook URL and no text or blocks, a completed order posts the auto-generated Block Kit message to the webhook channel.',
  in: createEvent({
    name: 'order complete',
    timestamp: 1700000750000,
    data: { id: 'ORD-500', total: 299.99, currency: 'EUR' },
    source: { type: 'express', platform: 'server' },
  }),
  settings: {
    token: undefined,
    webhookUrl: 'https://hooks.slack.com/services/T00/B00/xxx',
  },
  out: [
    [
      'sendServer',
      'https://hooks.slack.com/services/T00/B00/xxx',
      JSON.stringify({
        text: 'order complete',
        blocks: [
          {
            type: 'header',
            text: { type: 'plain_text', text: 'order complete' },
          },
          {
            type: 'section',
            fields: [
              { type: 'mrkdwn', text: '*id:*\nORD-500', verbatim: true },
              { type: 'mrkdwn', text: '*total:*\n299.99', verbatim: true },
              { type: 'mrkdwn', text: '*currency:*\nEUR', verbatim: true },
            ],
          },
          {
            type: 'context',
            elements: [{ type: 'mrkdwn', text: 'Source: express' }],
          },
        ],
        unfurl_links: false,
        unfurl_media: false,
        mrkdwn: true,
      }),
      {},
    ],
  ],
};

/** Webhook mode replies in a thread: the webhook takes thread_ts. */
export const webhookThreadReply: Flow.StepExample<Partial<Settings>> = {
  title: 'Webhook threaded reply',
  description:
    'In webhook mode a rule with threadTs and replyBroadcast posts the message as a reply in that thread, also shown in the channel.',
  in: getEvent('checkout shipping', {
    timestamp: 1700000800000,
    data: { step: 3 },
  }),
  settings: {
    token: undefined,
    webhookUrl: 'https://hooks.slack.com/services/T00/B00/xxx',
  },
  mapping: {
    settings: {
      text: 'Checkout step: ${data.step}',
      threadTs: '1700000000.000050',
      replyBroadcast: true,
    },
  },
  out: [
    [
      'sendServer',
      'https://hooks.slack.com/services/T00/B00/xxx',
      JSON.stringify({
        text: 'Checkout step: 3',
        unfurl_links: false,
        unfurl_media: false,
        mrkdwn: true,
        thread_ts: '1700000000.000050',
        reply_broadcast: true,
      }),
      {},
    ],
  ],
};

/** A webhook posts to its own channel only: a DM rule fails the start. */
export const webhookDm: Flow.StepExample<Partial<Settings>> = {
  public: false,
  title: 'DM rule in webhook mode',
  description:
    'A webhook posts only to the channel it was created for, so a rule with channel, dm, ephemeral or user fails the start with config and nothing is posted.',
  in: createEvent({
    name: 'user signup',
    timestamp: 1700000810000,
    data: { plan: 'enterprise' },
  }),
  settings: {
    token: undefined,
    webhookUrl: 'https://hooks.slack.com/services/T00/B00/xxx',
  },
  mapping: {
    settings: { dm: true, user: 'U-NEW-USER', text: 'Welcome' },
  },
  out: [],
  outcome: { status: 'failed', code: 'config', retryable: false },
};

/** A silent rule posts nothing to Slack. */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description: 'A rule with silent: true posts no message to Slack.',
  in: getEvent('page view', { timestamp: 1700000990000 }),
  mapping: { silent: true },
  out: [],
};
