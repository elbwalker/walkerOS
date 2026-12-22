import { startFlow } from '@walkeros/collector';
import type { Collector, Logger } from '@walkeros/core';
import { Level } from '@walkeros/core';
import { destinationHubspot } from '..';
import type { HubSpotClientMock, PartialConfig } from '../types';

/** A client that records every call; `update` answers the contact update. */
export function recording(update = () => Promise.resolve()): {
  calls: unknown[][];
  client: HubSpotClientMock;
} {
  const calls: unknown[][] = [];
  return {
    calls,
    client: {
      events: {
        send: {
          basicApi: {
            send: async (request) => {
              calls.push(['send', request]);
            },
          },
          batchApi: {
            send: async ({ inputs }) => {
              calls.push(['batch', ...inputs]);
            },
          },
        },
      },
      crm: {
        contacts: {
          basicApi: {
            update: (...args) => {
              calls.push(['update', ...args]);
              return update();
            },
          },
        },
      },
    },
  };
}

/** A flow with one HubSpot destination; `lines` keeps every WARN and ERROR line. */
export async function flowWith(
  config: PartialConfig,
  client: HubSpotClientMock,
): Promise<{
  collector: Collector.Instance;
  lines: Array<[string, unknown]>;
}> {
  const lines: Array<[string, unknown]> = [];
  const handler: Logger.Handler = (level, message, context) => {
    if (level === Level.WARN || level === Level.ERROR)
      lines.push([message, context]);
  };
  const { collector } = await startFlow({
    logger: { level: 'WARN', handler },
    destinations: {
      hubspot: {
        code: destinationHubspot,
        config: {
          ...config,
          settings: {
            accessToken: 'pat',
            eventNamePrefix: 'pe1_',
            ...config.settings,
          },
        },
        env: { client },
      },
    },
  });
  return { collector, lines };
}
