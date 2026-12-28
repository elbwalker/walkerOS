import type { Mapping, Transformer, WalkerOS } from '@walkeros/core';
import {
  INTERNAL_SERVER_ERROR,
  StepError,
  deleteByPath,
  deriveSpanId,
  getByPath,
  getMappingValue,
  isArray,
  isObject,
  mergeMappingRule,
  setByPath,
} from '@walkeros/core';
import { defaultMapping } from './defaults';
import { prepare } from './prepare';
import type { Types } from './types';
import { isSignedBy } from './verify';

export const transformerShopify: Transformer.Init<Types> = ({ config }) => {
  const { secret = '', mapping } = config.settings ?? {};
  const secrets = isArray<string>(secret) ? secret : [secret];
  // Anyone can sign with an empty secret.
  if (
    !secrets.length ||
    secrets.some((item) => typeof item !== 'string' || !item)
  )
    throw new StepError('Config settings secret missing', { code: 'config' });
  const rules = mergeRules(mapping);

  return {
    type: 'shopify',
    config: { ...config, settings: { ...config.settings, secret } },

    // Neither the incoming event nor ingest.body is read: the signature covers
    // the text only, and a parsed body can differ from it.
    async push(_event, { collector, env, ingest, logger }) {
      const { headers, rawBody } = ingest;
      if (!isObject(headers) || typeof rawBody !== 'string' || !rawBody) {
        env.respond?.({
          status: 500,
          body: { success: false, error: INTERNAL_SERVER_ERROR },
        });
        // A source that does not read XML leaves rawBody empty.
        const missing = isObject(headers)
          ? "ingest.rawBody missing, map it in the source's config.ingest and let the webhook send JSON, not XML"
          : "ingest.headers missing, map it in the source's config.ingest";
        throw new StepError(`transformer-shopify: ${missing}`, {
          code: 'missing-input',
        });
      }

      const signature = headers['x-shopify-hmac-sha256'];
      if (
        typeof signature !== 'string' ||
        !isSignedBy(rawBody, signature, secrets)
      ) {
        env.respond?.({
          status: 401,
          body: { success: false, error: 'Unauthorized' },
        });
        // With its status it has an ERROR line of its own, so forged requests
        // cannot hide the line of a lost order.
        throw invalid('signature missing or wrong', 401);
      }

      const topic = headers['x-shopify-topic'];
      if (typeof topic !== 'string' || !topic)
        throw invalid('x-shopify-topic header missing');

      const rule = Object.hasOwn(rules, topic) ? rules[topic] : rules['*'];
      if (rule.ignore) {
        logger.debug(`transformer-shopify: ${topic} ignored by its rule`);
        return false;
      }

      const payload = prepare(rawBody);
      if (!payload) throw invalid(`${topic} is not a JSON object`);

      const need = (key: string, path = key): unknown => {
        const value = getByPath(payload, path);
        if (value === undefined) throw invalid(`${topic} without ${key}`);
        return value;
      };

      // The id follows Shopify's name, so a rule that renames keeps it.
      const webhookId = headers['x-shopify-webhook-id'];
      let id: string;
      if (topic === 'orders/create') {
        // Without the buyer's currency the plain amounts are in the shop's.
        need(
          'subtotal_price_set',
          'subtotal_price_set.presentment_money.currency_code',
        );
        need('subtotal_price_set', 'money.subtotal_price');
        id = deriveSpanId(`shopify order ${need('id')}`, 'complete');
      } else if (topic === 'refunds/create') {
        if (need('transactions', 'money.refunded') === 0) {
          logger.debug(`transformer-shopify: ${topic} moved no money`);
          return false;
        }
        need('currency', 'money.currency');
        need('order_id');
        id = deriveSpanId(`shopify refund ${need('id')}`, 'refund');
      } else {
        id = deriveSpanId(
          `shopify ${topic}`,
          typeof webhookId === 'string' && webhookId ? webhookId : rawBody,
        );
      }

      const name = rule.name ?? `shopify ${topic}`;
      const context = { collector, event: { name } };
      let event: WalkerOS.DeepPartialEvent = {
        id,
        name,
        trigger: topic,
        data: {},
        source: { type: 'shopify', platform: 'server' },
      };

      const data =
        rule.data && (await getMappingValue(payload, rule.data, context));
      if (data !== undefined) event = setByPath(event, 'data', data);
      for (const key of rule.remove ?? [])
        event = deleteByPath(event, `data.${key}`);

      for (const [path, value] of Object.entries(rule.policy ?? {})) {
        const resolved = await getMappingValue(payload, value, context);
        event = setByPath(
          event,
          path,
          path === 'timestamp' ? toTime(resolved) : resolved,
        );
      }

      // The collector gives an event without a text id the incoming event's.
      if (typeof event.id !== 'string' || !event.id) event = { ...event, id };

      return { event };
    },
  };
};

function invalid(message: string, status?: number): StepError {
  return new StepError(`transformer-shopify: ${message}`, {
    code: 'invalid',
    status,
  });
}

function mergeRules(
  mapping: Record<string, Mapping.Rule> = {},
): Record<string, Mapping.Rule> {
  const rules = { ...defaultMapping };
  for (const [topic, rule] of Object.entries(mapping))
    rules[topic] = mergeMappingRule(
      defaultMapping[topic] ?? defaultMapping['*'],
      rule,
    );
  return rules;
}

/** An ISO date as the event's milliseconds, undefined when it is none. */
function toTime(value: unknown): unknown {
  const time = typeof value === 'string' ? Date.parse(value) : value;
  return Number.isNaN(time) ? undefined : time;
}
