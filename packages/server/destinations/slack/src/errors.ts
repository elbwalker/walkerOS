import { isObject, StepError } from '@walkeros/core';

/**
 * Slack's platform errors a later attempt can get past; every other one
 * (channel_not_found, invalid_blocks) fails the same way again.
 */
const TRANSIENT_ERRORS = [
  'internal_error',
  'service_unavailable',
  'rate_limited',
  'ratelimited',
  'request_timeout',
];

/**
 * A failed Web API call as the collector reads it: a platform refusal by
 * its Slack error, an HTTP answer by its status, a 429 the client rejected
 * at once as retryable. The SDK's own message stays on `cause`.
 */
export function slackError(error: unknown): StepError {
  const failed = () =>
    new StepError('Slack request failed', { code: 'transport', cause: error });
  if (!(error instanceof Error) || !('code' in error)) return failed();

  if (error.code === 'slack_webapi_platform_error') {
    const data = 'data' in error ? error.data : undefined;
    const refusal = isObject(data) ? String(data.error) : 'unknown';
    return new StepError(`Slack refused the message: ${refusal}`, {
      code: 'transport',
      retryable: TRANSIENT_ERRORS.includes(refusal),
      cause: error,
    });
  }

  const status =
    error.code === 'slack_webapi_rate_limited_error'
      ? 429
      : error.code === 'slack_webapi_http_error' &&
          'statusCode' in error &&
          typeof error.statusCode === 'number'
        ? error.statusCode
        : undefined;
  if (status === undefined) return failed();
  return new StepError(`Slack answered HTTP ${status}`, {
    code: 'transport',
    status,
    cause: error,
  });
}

/** Rethrows a failed call as {@link slackError}. */
export function rethrow(error: unknown): never {
  throw slackError(error);
}
