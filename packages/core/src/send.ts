import type { SendDataValue, SendHeaders } from './types/send';
import { isSameType } from './is';
import { assign } from './assign';

export type { SendDataValue, SendHeaders, SendResponse } from './types/send';

/**
 * Transforms data to a string.
 *
 * @param data The data to transform.
 * @returns The transformed data.
 */
export function transformData(data?: SendDataValue): string | undefined {
  if (data === undefined) return data;

  return isSameType(data, '' as string) ? data : JSON.stringify(data);
}

/** A transformed body as a batch item: JSON object or array text becomes its value. */
export function fromBody(body: SendDataValue): unknown {
  if (typeof body !== 'string') return body;
  try {
    const parsed: unknown = JSON.parse(body);
    return typeof parsed === 'object' && parsed !== null ? parsed : body;
  } catch {
    return body;
  }
}

/**
 * Gets the headers for a request.
 *
 * @param headers The headers to merge with the default headers.
 * @returns The merged headers.
 */
export function getHeaders(headers: SendHeaders = {}): SendHeaders {
  return assign(
    {
      'Content-Type': 'application/json; charset=utf-8',
    },
    headers,
  );
}
