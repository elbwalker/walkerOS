import { startFlow } from '@walkeros/collector';
import type { Collector, Logger, WalkerOS } from '@walkeros/core';
import { isObject, Level } from '@walkeros/core';
import { destinationKlaviyo } from '..';
import type { Env, PartialConfig } from '../types';

/** Both APIs, recording the attributes of every event and profile. */
export function recording(): {
  events: WalkerOS.AnyObject[];
  profiles: WalkerOS.AnyObject[];
  env: Env;
} {
  const record =
    (attributes: WalkerOS.AnyObject[]) => (body: Record<string, unknown>) => {
      const { data } = body;
      if (isObject(data) && isObject(data.attributes))
        attributes.push(data.attributes);
      return Promise.resolve({});
    };
  const events: WalkerOS.AnyObject[] = [];
  const profiles: WalkerOS.AnyObject[] = [];
  return {
    events,
    profiles,
    env: {
      eventsApi: { createEvent: record(events) },
      profilesApi: { createOrUpdateProfile: record(profiles) },
    },
  };
}

/** A flow with one Klaviyo destination; `lines` keeps every WARN and ERROR line. */
export async function flowWith(
  config: PartialConfig,
  env: Env,
  level: 'ERROR' | 'WARN' = 'WARN',
): Promise<{
  collector: Collector.Instance;
  lines: Array<[string, unknown]>;
}> {
  const lines: Array<[string, unknown]> = [];
  const handler: Logger.Handler = (at, message, context) => {
    if (at === Level.WARN || at === Level.ERROR) lines.push([message, context]);
  };
  const { collector } = await startFlow({
    logger: { level, handler },
    destinations: {
      klaviyo: {
        code: destinationKlaviyo,
        config: {
          ...config,
          settings: { apiKey: 'pk_test_key', ...config.settings },
        },
        env,
      },
    },
  });
  return { collector, lines };
}
