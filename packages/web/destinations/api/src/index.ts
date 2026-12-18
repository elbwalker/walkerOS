import type { SendDataValue, SendHeaders, WalkerOS } from '@walkeros/core';
import type { Config, Settings, Destination } from './types';
import {
  fromBody,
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
  const { credentials = 'omit', referrerPolicy = 'no-referrer' } = settings;
  await sendWebFn(url, body, {
    headers,
    method,
    transport,
    timeout: config.timeout,
    // Beacon and xhr can set neither.
    ...(transport === 'fetch' && { credentials, referrerPolicy }),
  });
}

export const destinationAPI: Destination = {
  type: 'api',

  config: {},

  init({ config, logger }) {
    const { url, headers, method, transport, credentials, referrerPolicy } =
      config.settings || {};
    if (!url)
      throw new StepError('API destination needs settings.url', {
        code: 'config',
      });
    if (transport !== 'beacon' && transport !== 'xhr') return;

    // Neither can omit cookies or the Referer.
    if (credentials || referrerPolicy)
      throw new StepError(
        `API destination cannot set settings.${credentials ? 'credentials' : 'referrerPolicy'} with transport ${transport}`,
        { code: 'config' },
      );

    // A beacon is always a POST without headers.
    if (transport === 'beacon') {
      if (headers && Object.keys(headers).length)
        throw new StepError(
          'API destination cannot send settings.headers with transport beacon',
          { code: 'config' },
        );
      if (method && method.toUpperCase() !== 'POST')
        throw new StepError(
          `API destination cannot send method ${method} with transport beacon`,
          { code: 'config' },
        );
    }

    if (!Object.keys(config.consent || {}).length)
      logger.error(
        `API destination sends cookies and the Referer with transport ${transport}: set config.consent or use transport fetch`,
      );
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

    // A silent entry sends nothing, nor does one whose data mapping resolved
    // to nothing.
    const items = batch.entries.flatMap((entry): unknown[] => {
      if (entry.rule?.silent) return [];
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
  },
};

export default destinationAPI;
