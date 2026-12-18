import type { Flow } from '@walkeros/core';
import type { BotSettings } from '../types';

type Example = Flow.StepExample<BotSettings>;

/** One instance for every transport; an unannotated request is a fetch. */
const contextFromTransport: BotSettings = {
  context: [{ key: 'ingest.transport' }, { value: 'fetch' }],
};

const baseEvent = {
  name: 'page view',
  data: { title: 'Home', id: '/' },
  id: 'ev-1700000600',
  trigger: 'load',
  entity: 'page',
  action: 'view',
  timestamp: 1700000600000,
  source: { type: 'express', platform: 'server' as const },
};

/** Real Chrome, nothing to report. */
export const humanChrome: Example = {
  title: 'Human visitor (Chrome)',
  description: 'Modern Chrome UA. No bot signals.',
  in: { ...baseEvent },
  out: [
    [
      'return',
      {
        event: {
          ...baseEvent,
          user: { botScore: 0, botCategory: 'human' },
        },
      },
    ],
  ],
};

/** GPTBot, an AI training crawler. */
export const gptBotCrawler: Example = {
  title: 'GPTBot training crawler',
  description:
    'OpenAI training crawler. The category says what it is, the product says which one.',
  in: { ...baseEvent, id: 'ev-1700000601' },
  out: [
    [
      'return',
      {
        event: {
          ...baseEvent,
          id: 'ev-1700000601',
          user: {
            botScore: 90,
            botCategory: 'ai-crawler',
            botProduct: 'GPTBot',
          },
        },
      },
    ],
  ],
};

/** ChatGPT-User, an AI agent acting for a person. */
export const chatgptUserAgent: Example = {
  title: 'ChatGPT-User (AI agent)',
  description:
    'A person routed an AI to fetch this page. Same score as a crawler because it is still software; the category is what lets a destination keep this traffic.',
  in: { ...baseEvent, id: 'ev-1700000602' },
  out: [
    [
      'return',
      {
        event: {
          ...baseEvent,
          id: 'ev-1700000602',
          user: {
            botScore: 90,
            botCategory: 'ai-agent',
            botProduct: 'ChatGPT-User',
          },
        },
      },
    ],
  ],
};

/** Googlebot, a search crawler: the one named bot that renders JavaScript. */
export const searchCrawler: Example = {
  title: 'Googlebot (search crawler)',
  description:
    'Correlates with organic discoverability, so it is worth separating from both AI crawlers and unnamed automation.',
  in: { ...baseEvent, id: 'ev-1700000605' },
  out: [
    [
      'return',
      {
        event: {
          ...baseEvent,
          id: 'ev-1700000605',
          user: {
            botScore: 90,
            botCategory: 'search-crawler',
            botProduct: 'Googlebot',
          },
        },
      },
    ],
  ],
};

export const pixelWildcardAccept: Example = {
  title: 'Wildcard Accept on an annotated pixel',
  description:
    'The pixel embed URL carries ?transport=pixel and the source lifts it into ingest, so this request is scored against the pixel profile. Browsers send a typed image Accept when they load an image, so the wildcard is worth 25.',
  settings: contextFromTransport,
  in: { ...baseEvent, id: 'ev-1700000608' },
  out: [
    [
      'return',
      {
        event: {
          ...baseEvent,
          id: 'ev-1700000608',
          user: { botScore: 25, botCategory: 'suspicious' },
        },
      },
    ],
  ],
};

/** The web API destination at its defaults: no annotation, the fallback decides. */
export const unannotatedFetchFallback: Example = {
  title: 'Unannotated request falls back to fetch',
  description:
    'No ?transport= on the request, so the trailing { value: "fetch" } pins fetch. The web API destination posts this way by default, with a wildcard Accept and Content-Type application/json, and both are what a browser fetch sends, so it scores 0. Under a beacon pin the same request would score 75, because the beacon profile accepts only text/plain.',
  settings: contextFromTransport,
  in: { ...baseEvent, id: 'ev-1700000609' },
  out: [
    [
      'return',
      {
        event: {
          ...baseEvent,
          id: 'ev-1700000609',
          user: { botScore: 0, botCategory: 'human' },
        },
      },
    ],
  ],
};

/** A Chromium UA whose client hints disagree with it. */
export const headerMismatch: Example = {
  title: 'Client hints contradict the UA',
  description:
    'The UA claims Chrome 124, Sec-CH-UA says Chromium 98. Graded evidence, not proof: frozen WebView UAs and enterprise UA-reduction policies produce the same mismatch, so the outcome is "suspicious" and never "automation".',
  in: { ...baseEvent, id: 'ev-1700000606' },
  out: [
    [
      'return',
      {
        event: {
          ...baseEvent,
          id: 'ev-1700000606',
          user: { botScore: 30, botCategory: 'suspicious' },
        },
      },
    ],
  ],
};

/** curl, caught by isbot but not named. */
export const curlClient: Example = {
  public: false,
  description:
    'curl. isbot recognises it as automated without naming a product, so it sits a rung below the UA maps.',
  in: { ...baseEvent, id: 'ev-1700000603' },
  out: [
    [
      'return',
      {
        event: {
          ...baseEvent,
          id: 'ev-1700000603',
          user: { botScore: 80, botCategory: 'automation' },
        },
      },
    ],
  ],
};

/** No User-Agent on an otherwise wired request. */
export const missingUA: Example = {
  public: false,
  description:
    'No User-Agent, but the pipeline is delivering other signals. UA stripping is overwhelmingly bots or hardened privacy tools.',
  in: { ...baseEvent, id: 'ev-1700000604' },
  out: [
    [
      'return',
      {
        event: {
          ...baseEvent,
          id: 'ev-1700000604',
          user: { botScore: 70, botCategory: 'automation' },
        },
      },
    ],
  ],
};

/** Nothing in ingest at all: not measured, which is not the same as human. */
export const unwiredPipeline: Example = {
  public: false,
  description:
    'No signal resolved, so the score is null rather than 0. Writing null overwrites any client-supplied value and still evaluates false under a "botScore > 50" filter. ingest.bot.reasons names the missing mappings.',
  in: { ...baseEvent, id: 'ev-1700000607' },
  out: [
    [
      'return',
      {
        event: {
          ...baseEvent,
          id: 'ev-1700000607',
          user: { botScore: null, botCategory: 'unknown' },
        },
      },
    ],
  ],
};
