import { createHmac } from 'node:crypto';
import { Source, createRespond } from '@walkeros/core';
import type {
  Elb,
  Logger,
  Mapping,
  RespondOptions,
  Transformer,
  WalkerOS,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { transformerShopify } from '../transformer';
import type { Types } from '../types';

export interface Delivery {
  headers: Record<string, string>;
  rawBody: string;
  /** What the source parsed from the request. */
  body?: unknown;
}

type ServerPush = (
  delivery: Partial<Delivery>,
  event?: WalkerOS.DeepPartialEvent,
) => Promise<Elb.PushResult>;
type ServerTypes = Source.Types<unknown, unknown, ServerPush>;

interface Shop {
  send: ServerPush;
  decoded: WalkerOS.DeepPartialEvent[];
  delivered: WalkerOS.Event[];
  answers: RespondOptions[];
  logs: Array<{ level: Logger.Level; message: string; text: string }>;
}

export const SECRET = 'example-webhook-secret';

/** A delivery as Shopify sends it, signed with `secret`. */
export function signed(
  topic: string,
  rawBody: string,
  secret = SECRET,
): Delivery {
  return {
    headers: {
      'x-shopify-topic': topic,
      'x-shopify-hmac-sha256': createHmac('sha256', secret)
        .update(rawBody)
        .digest('base64'),
      'x-shopify-webhook-id': 'webhook-1',
    },
    rawBody,
  };
}

/**
 * A real collector with an HTTP-like source that hands every delivery to the
 * decoder in its `before` chain. `decoded` holds what the decoder returned,
 * `delivered` what the destination got.
 */
export async function startShop(
  config: Transformer.Config<Types> = { settings: { secret: SECRET } },
  ingest: Mapping.Data = {
    map: {
      headers: { key: 'headers' },
      rawBody: { key: 'rawBody' },
      body: { key: 'body' },
    },
  },
  consent?: WalkerOS.Consent,
): Promise<Shop> {
  const decoded: Shop['decoded'] = [];
  const delivered: Shop['delivered'] = [];
  const answers: Shop['answers'] = [];
  const logs: Shop['logs'] = [];

  const { collector } = await startFlow({
    consent,
    logger: {
      level: 'DEBUG',
      handler: (level, message, context, scope) => {
        logs.push({
          level,
          message,
          text: JSON.stringify([message, context, scope]),
        });
      },
    },
    sources: {
      http: {
        before: 'shopify',
        next: 'spy',
        config: { ingest },
        code: async (context): Promise<Source.Instance<ServerTypes>> => ({
          type: 'http',
          config: context.config,
          push: (delivery, event = { name: 'http request' }) =>
            context.withScope(
              {
                method: 'POST',
                url: '',
                path: '/shopify',
                query: {},
                headers: delivery.headers ?? {},
                body: delivery.body,
                rawBody: delivery.rawBody,
                raw: {},
              },
              createRespond((options) => answers.push(options)),
              (env) => env.push(event),
            ),
        }),
      },
    },
    transformers: {
      shopify: { code: transformerShopify, config },
      spy: {
        code: async (context) => ({
          type: 'spy',
          config: context.config,
          push: (event) => {
            decoded.push(event);
          },
        }),
      },
    },
    destinations: {
      warehouse: {
        code: {
          type: 'warehouse',
          config: {},
          push: (event) => {
            delivered.push(event);
          },
        },
      },
    },
  });

  return {
    send: Source.getSource<ServerTypes>(collector, 'http').push,
    decoded,
    delivered,
    answers,
    logs,
  };
}
