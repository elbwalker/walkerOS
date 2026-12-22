import { startFlow } from '@walkeros/collector';
import type { Logger, WalkerOS } from '@walkeros/core';
import { Level } from '@walkeros/core';
import { destinationCustomerIo } from '..';
import type { CustomerIoTrackClientMock, Env, PartialConfig } from '../types';

/** A track client that records every call and answers it. */
export function recording(): {
  calls: unknown[][];
  trackClient: CustomerIoTrackClientMock;
} {
  const calls: unknown[][] = [];
  const method =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args]);
      return Promise.resolve({});
    };
  return {
    calls,
    trackClient: {
      identify: method('identify'),
      track: method('track'),
      trackAnonymous: method('trackAnonymous'),
      destroy: method('destroy'),
      suppress: method('suppress'),
      unsuppress: method('unsuppress'),
      addDevice: method('addDevice'),
      deleteDevice: method('deleteDevice'),
      mergeCustomers: method('mergeCustomers'),
    },
  };
}

/**
 * A flow with one Customer.io destination. `push` answers the reason of a
 * failed push; `lines` keeps every WARN and ERROR line.
 */
export async function flowWith(
  config: PartialConfig,
  env: Env,
): Promise<{
  lines: Array<[string, unknown]>;
  push: (event: WalkerOS.DeepPartialEvent) => Promise<unknown>;
}> {
  const lines: Array<[string, unknown]> = [];
  const handler: Logger.Handler = (level, message, context) => {
    if (level === Level.WARN || level === Level.ERROR)
      lines.push([message, context]);
  };
  const { collector } = await startFlow({
    logger: { level: 'WARN', handler },
    destinations: {
      customerio: {
        code: destinationCustomerIo,
        config: {
          ...config,
          settings: { siteId: 'site', apiKey: 'key', ...config.settings },
        },
        env,
      },
    },
  });
  const push = async (event: WalkerOS.DeepPartialEvent) =>
    (await collector.push(event)).failed?.customerio?.reason;
  return { lines, push };
}
