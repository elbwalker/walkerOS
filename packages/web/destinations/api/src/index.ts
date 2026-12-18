import type { SendDataValue, SendHeaders, WalkerOS } from '@walkeros/core';
import type { Config, Settings, Destination } from './types';
import {
  isDefined,
  mappedData,
  StepError,
  withoutRemoved,
} from '@walkeros/core';
import { sendWeb } from '@walkeros/web-core';

// Types
export * as DestinationAPI from './types';

/**
 * Adds a W3C `traceparent` header built from the event's trace id and span id
 * so the receiving collector can stitch the span across the wire. Emission is
 * best-effort and unconditional on presence: values are passed through verbatim
 * (a malformed id yields a header the strict server-side parser rejects, which
 * is intended). A user-configured `traceparent` always wins; header names are
 * case-insensitive on the wire, so the check matches any casing.
 */
function withTraceparent(
  event: WalkerOS.Event,
  headers?: SendHeaders,
): SendHeaders | undefined {
  const trace = event.source?.trace;
  const { id } = event;
  const userSet =
    headers &&
    Object.keys(headers).some((key) => key.toLowerCase() === 'traceparent');
  if (!trace || !id || userSet) return headers;

  return { ...headers, traceparent: `00-${trace}-${id}-01` };
}

async function send(
  body: SendDataValue,
  settings: Settings,
  sendWebFn: typeof sendWeb,
  config: Pick<Config, 'timeout'>,
): Promise<void> {
  const { url, headers, method, transport = 'fetch' } = settings;
  await sendWebFn(url, body, {
    headers,
    method,
    transport,
    timeout: config.timeout,
  });
}

/** A transformed body as a batch item: JSON object or array text becomes its value. */
function fromBody(body: SendDataValue): unknown {
  if (typeof body !== 'string') return body;
  try {
    const parsed: unknown = JSON.parse(body);
    return typeof parsed === 'object' && parsed !== null ? parsed : body;
  } catch {
    return body;
  }
}

export const destinationAPI: Destination = {
  type: 'api',

  config: {},

  init({ config }) {
    const { url } = config.settings || {};
    if (!url)
      throw new StepError('API destination needs settings.url', {
        code: 'config',
      });
  },

  async push(event, context) {
    const { config, rule, env, logger } = context;
    const { settings } = config;
    const { url, transform } = settings || {};

    if (!url)
      throw new StepError('API destination needs settings.url', {
        code: 'config',
      });

    // A silent rule sends nothing
    if (!rule?.silent) {
      const { set, data } = mappedData(context);
      if (set && !isDefined(data))
        logger.debug('Data mapping resolved to nothing, nothing written', {
          event: event.name,
        });
      else {
        const eventData = set ? data : withoutRemoved(event, rule);
        // Transform returns body directly, otherwise stringify
        const body = transform
          ? transform(eventData, config, rule)
          : JSON.stringify(eventData);

        const headers = withTraceparent(event, settings?.headers);

        await send(
          body,
          { ...settings, url, headers },
          env.sendWeb || sendWeb,
          config,
        );
      }
    }
  },

  async pushBatch(batch, context) {
    const { config, rule, env, logger } = context;
    const { settings } = config;
    const { url, transform } = settings || {};

    if (!url)
      throw new StepError('API destination needs settings.url', {
        code: 'config',
      });

    // A silent rule sends nothing
    if (!rule?.silent) {
      // An entry whose data mapping resolved to nothing is left out.
      const items = batch.entries.flatMap((entry): unknown[] => {
        const { set, data } = mappedData({
          ...context,
          rule: entry.rule,
          data: entry.data,
        });
        if (!set) return [withoutRemoved(entry.event, entry.rule)];
        if (isDefined(data)) return [data];
        logger.debug('Data mapping resolved to nothing, nothing written', {
          event: entry.event.name,
        });
        return [];
      });

      if (items.length) {
        // Apply transform to each item if defined, then stringify the array. A
        // transform returns one serialized body, so a JSON string joins the
        // array as its value instead of as an escaped string.
        const payload = transform
          ? items.map((item) => fromBody(transform(item, config, rule)))
          : items;

        // No traceparent here: a batch may aggregate events from distinct
        // upstream traces, so there is no single identity to stamp. Per-event
        // correlation is emitted on the non-batched push path only.
        await send(
          JSON.stringify(payload),
          { ...settings, url },
          env.sendWeb || sendWeb,
          config,
        );
      }
    }
  },
};

export default destinationAPI;
