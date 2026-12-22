// schemaRegistry.ts
import type { Logger } from '@walkeros/core';
import type { SchemaRegistrySetup } from './types';
import { StepError } from '@walkeros/core';
import { sendServer } from '@walkeros/server-core';

/**
 * Register a schema with a Confluent-compatible Schema Registry.
 *
 * Idempotent: an identical schema is answered 2xx with its existing id. A 409
 * is the registry refusing the schema as incompatible, so setup fails.
 *
 * If `compatibility` is set, sets the per-subject compatibility level via
 * PUT /config/<subject> first: the level decides whether the registry takes
 * the schema.
 */
export async function registerSchema(
  options: SchemaRegistrySetup,
  logger: Logger.Instance,
): Promise<boolean> {
  const { url, subject, schema, schemaType, compatibility, auth } = options;
  const base = url.replace(/\/$/, '');
  const path = encodeURIComponent(subject);
  const headers = {
    ...buildHeaders(auth),
    'Content-Type': 'application/vnd.schemaregistry.v1+json',
  };

  if (compatibility) {
    try {
      await sendServer(
        `${base}/config/${path}`,
        { compatibility },
        { headers, method: 'PUT' },
      );
    } catch (error) {
      throw failed('PUT /config', error);
    }
    logger.info('setup: compatibility set', { subject, compatibility });
  }

  try {
    await sendServer(
      `${base}/subjects/${path}/versions`,
      { schema, schemaType },
      { headers },
    );
  } catch (error) {
    if (error instanceof StepError && error.status === 409)
      throw new StepError(
        `Schema Registry refused the schema for subject ${subject} as incompatible (409)`,
        { code: 'config', status: 409, body: error.body },
      );
    throw failed('POST', error);
  }
  logger.info('setup: schema registered', { subject });

  return true;
}

/** A failed registry call, named; the registry's answer stays on `body`. */
function failed(call: string, error: unknown): unknown {
  if (!(error instanceof StepError)) return error;
  const { message, code, status, retryable, body, cause } = error;
  if (code === 'config')
    return new StepError(
      'Schema Registry request refused: check setup.schemaRegistry.url, and put credentials in auth, not in the url',
      { code },
    );
  return new StepError(`Schema Registry ${call} failed: ${message}`, {
    code,
    status,
    retryable,
    body,
    cause,
  });
}

function buildHeaders(
  auth: SchemaRegistrySetup['auth'],
): Record<string, string> {
  if (!auth) return {};
  const token = Buffer.from(`${auth.username}:${auth.password}`).toString(
    'base64',
  );
  return { Authorization: `Basic ${token}` };
}
