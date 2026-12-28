import type { Elb, Mapping, Source } from '@walkeros/core';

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

/** `window.shopifyPixel`, as the custom pixel snippet creates and fills it. */
export interface ShopifyPixel {
  init?: unknown;
  browser?: unknown;
  events: unknown[];
}

export interface Settings {
  /**
   * Shopify's consent keys to walkerOS consent groups, merged over the
   * defaults. With two keys on one group any denial denies.
   */
  categoryMap?: Record<string, string>;
  /** Changes to the default rules, by Shopify event name. `*` is for every other event. */
  mapping?: Record<string, Mapping.Rule>;
}

export interface Env extends Source.BaseEnv {
  /** The page the snippet runs on. Defaults to the global window. */
  window?: object;
}

export type Types = Source.Types<Settings, unknown, Elb.Fn, Env>;
