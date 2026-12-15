import {
  networkErrorMessage,
  resolveDestinationTimeout,
  StepError,
} from '@walkeros/core';

/**
 * A request aborted after `timeout` (the destination default when unset),
 * whose network failure is thrown as a `StepError`, as `sendServer` does.
 */
export async function send(
  url: string,
  init: RequestInit,
  timeout?: number,
): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(resolveDestinationTimeout(timeout)),
    });
  } catch (err) {
    throw new StepError(networkErrorMessage(err), {
      code: 'transport',
      cause: err,
    });
  }
}
