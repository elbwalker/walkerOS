import type { SendDataValue } from '@walkeros/core';
import type { Config, Settings, Destination, Env } from './types';
import {
  fromBody,
  isDefined,
  mappedData,
  StepError,
  withoutRemoved,
} from '@walkeros/core';
import { sendServer } from '@walkeros/server-core';

// Types
export * as DestinationAPI from './types';

async function send(
  body: SendDataValue,
  settings: Settings,
  env: Env | undefined,
  config: Pick<Config, 'timeout'>,
): Promise<void> {
  const { url, headers, method, timeout } = settings;
  const sendServerFn = env?.sendServer || sendServer;

  await sendServerFn(url, body, {
    headers,
    method,
    timeout: timeout ?? config.timeout,
  });
}

function missingUrl(): StepError {
  return new StepError('Config settings url missing', { code: 'config' });
}

/** GET and HEAD carry no body, so the event would never arrive. */
function checkMethod({ method }: Partial<Settings> = {}): void {
  const name = method?.toUpperCase();
  if (name === 'GET' || name === 'HEAD')
    throw new StepError(
      `API destination cannot send the event with method ${name}: use POST, PUT, PATCH or DELETE`,
      { code: 'config' },
    );
}

export const destinationAPI: Destination = {
  type: 'api',

  config: {},

  env: { sendServer },

  async init({ config }) {
    if (!config.settings?.url) throw missingUrl();
    checkMethod(config.settings);
    return config;
  },

  async push(event, context) {
    const { config, rule, env, logger } = context;
    const { settings } = config;
    const { url, method, transform } = settings || {};

    if (!url) throw missingUrl();
    checkMethod(settings);

    // A silent rule has no call of its own: nothing to send.
    if (!rule?.silent) {
      const { set, data } = mappedData(context);
      if (set && !isDefined(data))
        logger.debug('Data mapping resolved to nothing, nothing written', {
          event: event.name,
        });
      else {
        const eventData = set ? data : withoutRemoved(event, rule);
        const body = transform
          ? transform(eventData, config, rule) // Transform event data
          : JSON.stringify(eventData);

        logger?.debug('API destination sending request', {
          url,
          method: method || 'POST',
          eventName: event.name,
        });

        await send(body, { ...settings, url }, env, config);
      }
    }
  },

  async pushBatch(batch, context) {
    const { config, rule, env, logger } = context;
    const { settings } = config;
    const { url, method, transform } = settings || {};

    if (!url) throw missingUrl();
    checkMethod(settings);

    // Silent rules have no call of their own, nor has an entry whose data
    // mapping resolved to nothing; with nothing left, send nothing.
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
    if (items.length > 0) {
      // Transform applies per item; a JSON body joins the array as its value
      const payload = transform
        ? items.map((item) => fromBody(transform(item, config, rule)))
        : items;

      logger?.debug('API destination sending batch', {
        url,
        method: method || 'POST',
        events: items.length,
      });

      await send(JSON.stringify(payload), { ...settings, url }, env, config);
    }
  },
};

export default destinationAPI;
