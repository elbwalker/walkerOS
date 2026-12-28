import type { Mapping, RespondFn, Transformer } from '@walkeros/core';

declare module '@walkeros/core' {
  interface SourceMap {
    shopify: {
      type: 'shopify';
      /** `web` from the pixel, `server` from a webhook. */
      platform?: 'web' | 'server';
      url?: string;
      referrer?: string;
    };
  }
}

export interface Settings {
  /**
   * The secret Shopify signs the webhooks with. With a list any match passes,
   * so a rotation loses nothing.
   */
  secret: string | string[];
  /** Changes to the default rules, by topic. `*` is for every other topic. */
  mapping?: Record<string, Mapping.Rule>;
}

export interface Env extends Transformer.BaseEnv {
  /** The request's respond function, set by the source per request. */
  respond?: RespondFn;
}

export type Types = Transformer.Types<Settings, Env>;
