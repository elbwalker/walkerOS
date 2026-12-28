import type { Mapping, Source, WalkerOS } from '@walkeros/core';
import {
  deleteByPath,
  deriveSpanId,
  getByPath,
  getMappingValue,
  isArray,
  isObject,
  isString,
  mergeMappingRule,
  setByPath,
  tryCatchAsync,
} from '@walkeros/core';
import { defaultCategoryMap, defaultMapping } from './defaults';
import { prepare } from './prepare';
import type { ShopifyPixel, Types } from './types';

export type { Settings, ShopifyPixel } from './types';

export const sourceShopify: Source.Init<Types> = ({
  collector,
  config,
  env,
  logger,
}) => {
  const { settings = {} } = config;
  const rules = mergeRules(settings.mapping);
  const categoryMap = { ...defaultCategoryMap, ...settings.categoryMap };

  let pixel: ShopifyPixel | undefined;
  let running = false;
  let handled: Promise<unknown> = Promise.resolve();

  // One entry after the other: a rule resolves asynchronously and must not
  // let a later entry pass. Nobody waits for a delivery, since the next click
  // may close the page.
  const handle = (entry: unknown) => {
    // At once, so the next flow on the page starts with this choice and not
    // with the one from page load.
    if (pixel && isConsent(entry)) pixel.init = entry;
    // Even a log handler that throws must not stop the entries behind.
    handled = handled.then(() => read(entry)).catch(() => undefined);
  };

  const read = tryCatchAsync(
    async (entry: unknown) => {
      if (isConsent(entry)) {
        env.elb('walker consent', toConsent(entry.customerPrivacy));
        return;
      }

      const event = await toEvent(entry);
      if (event) env.push(event);
    },
    () => {
      // Without the error, which can quote the entry.
      logger.error('source-shopify: a queue entry could not be read');
    },
  );

  function toConsent(privacy: unknown): WalkerOS.Consent {
    const consent: WalkerOS.Consent = {};
    // Any deny denies, and only an explicit true allows.
    for (const [key, group] of Object.entries(categoryMap))
      consent[group] =
        consent[group] !== false && getByPath(privacy, key) === true;
    return consent;
  }

  async function toEvent(
    entry: unknown,
  ): Promise<WalkerOS.DeepPartialEvent | undefined> {
    const payload = prepare(entry);
    const trigger = payload?.name;
    if (!isString(trigger)) {
      logger.debug('source-shopify: a queue entry without a name, no event');
      return;
    }

    const rule = rules.get(trigger) ?? rules.get('*') ?? {};
    if (rule.ignore) {
      logger.debug(`source-shopify: ${trigger} ignored by its rule`);
      return;
    }

    const name = rule.name ?? `shopify ${trigger}`;
    const context = { collector, event: { name } };
    let event: WalkerOS.DeepPartialEvent = {
      name,
      trigger,
      data: {},
      source: { type: 'shopify', platform: 'web' },
    };

    const facts: Mapping.Policy = {
      timestamp: 'timestamp',
      'user.device': 'clientId',
      'source.url': 'context.document.location.href',
      'source.referrer': 'context.document.referrer',
      ...rule.policy,
    };

    const data =
      rule.data && (await getMappingValue(payload, rule.data, context));
    if (data !== undefined) event = setByPath(event, 'data', data);
    for (const key of rule.remove ?? [])
      event = deleteByPath(event, `data.${key}`);
    for (const [path, value] of Object.entries(facts)) {
      const resolved = await getMappingValue(payload, value, context);
      event = setByPath(
        event,
        path,
        path === 'timestamp' ? toTime(resolved) : resolved,
      );
    }

    // The id follows Shopify's name, so a rule that renames keeps it. A rule
    // on the id counts only when it finds one.
    const orderId =
      trigger === 'checkout_completed' &&
      getByPath(payload, 'data.checkout.order.id');
    if (orderId && !(isString(event.id) && event.id))
      event.id = deriveSpanId(`shopify order ${orderId}`, 'complete');

    return event;
  }

  return {
    type: 'shopify',
    config: { ...config, settings },
    push: env.elb,

    init() {
      const page = env.window ?? globalThis.window;
      const found = page && 'shopifyPixel' in page && page.shopifyPixel;
      if (!isPixel(found)) {
        logger.error(
          'source-shopify: window.shopifyPixel is missing, so no event or consent arrives. Paste the custom pixel snippet in Shopify under Settings > Customer events: https://www.walkeros.io/docs/sources/web/shopify',
        );
        return;
      }

      pixel = found;
    },

    // Until the first run Shopify's entries wait in the queue itself.
    on(type) {
      if (type !== 'run' || running || !pixel) return;
      running = true;

      const { init, events } = pixel;
      if (isConsent(init)) handle(init);
      events.splice(0).forEach(handle);
      events.push = (...entries) => {
        entries.forEach(handle);
        return events.length;
      };
      if (!isConsent(init))
        logger.debug('source-shopify: init without customerPrivacy');
    },

    destroy() {
      // Later entries queue again, for the next flow on the page.
      if (pixel) Reflect.deleteProperty(pixel.events, 'push');
    },
  };
};

export default sourceShopify;

function isPixel(value: unknown): value is ShopifyPixel {
  return isObject(value) && isArray(value.events);
}

function isConsent(entry: unknown): entry is { customerPrivacy: unknown } {
  return isObject(entry) && 'customerPrivacy' in entry;
}

/** A Map, since a shop's own event can have any name, `constructor` too. */
function mergeRules(
  mapping: Record<string, Mapping.Rule> = {},
): Map<string, Mapping.Rule> {
  const rules = new Map(Object.entries(defaultMapping));
  const fallback = rules.get('*') ?? {};
  for (const [name, rule] of Object.entries(mapping))
    rules.set(name, mergeMappingRule(rules.get(name) ?? fallback, rule));
  return rules;
}

/** An ISO date as the event's milliseconds, undefined when it is none. */
function toTime(value: unknown): unknown {
  const time = isString(value) ? Date.parse(value) : value;
  return Number.isNaN(time) ? undefined : time;
}
