import type { Collector, Logger, WalkerOS } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { sourceShopify } from '../index';
import { examples } from '../dev';
import type { Settings, ShopifyPixel } from '../types';

export const consent = (allowed: boolean) => ({
  customerPrivacy: {
    analyticsProcessingAllowed: allowed,
    marketingAllowed: allowed,
    preferencesProcessingAllowed: allowed,
    saleOfDataAllowed: allowed,
  },
});

export interface Shop {
  collector: Collector.Instance;
  pixel: ShopifyPixel;
  /** What the destination without a consent rule got. */
  warehouse: WalkerOS.Event[];
  /** What the destination that needs marketing consent got. */
  ads: WalkerOS.Event[];
  logs: Array<{ level: Logger.Level; message: string; text: string }>;
  /** Pushes to the queue as the snippet's subscriptions do. */
  live: (...entries: unknown[]) => Promise<void>;
}

const started: Collector.Instance[] = [];

export const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

/** Runs the source on a real collector, on a page with `queue` waiting. */
export async function openShop({
  init = consent(true),
  queue = [],
  settings,
  run = true,
  pixel = examples.installPixel(init, [...queue]),
  slow = false,
  brokenLog = false,
}: {
  init?: unknown;
  queue?: unknown[];
  settings?: Settings;
  run?: boolean;
  pixel?: ShopifyPixel;
  /** The ads destination never answers. */
  slow?: boolean;
  /** The shop's log handler throws on every line of the source. */
  brokenLog?: boolean;
} = {}): Promise<Shop> {
  const warehouse: Shop['warehouse'] = [];
  const ads: Shop['ads'] = [];
  const logs: Shop['logs'] = [];

  const { collector } = await startFlow({
    run,
    logger: {
      level: 'DEBUG',
      handler: (level, message, context, scope) => {
        logs.push({
          level,
          message,
          text: JSON.stringify([message, context, scope]),
        });
        if (brokenLog && message.includes('source-shopify'))
          throw new Error('log handler');
      },
    },
    sources: { shopify: { code: sourceShopify, config: { settings } } },
    destinations: {
      warehouse: {
        code: {
          type: 'warehouse',
          config: {},
          push: (event) => {
            warehouse.push(event);
          },
        },
      },
      ads: {
        code: {
          type: 'ads',
          config: { consent: { marketing: true }, timeout: 200 },
          push: (event) => {
            ads.push(event);
            if (slow) return new Promise<void>(() => undefined);
          },
        },
      },
    },
  });
  started.push(collector);
  if (!slow) await settle();

  return {
    collector,
    pixel,
    warehouse,
    ads,
    logs,
    live: async (...entries) => {
      entries.forEach((entry) => pixel.events.push(entry));
      await settle();
    },
  };
}

/** Ends every flow of a test and takes the queue off the page. */
export async function closeShops(): Promise<void> {
  for (const collector of started.splice(0))
    await collector.command('shutdown');
  Reflect.deleteProperty(window, 'shopifyPixel');
}
