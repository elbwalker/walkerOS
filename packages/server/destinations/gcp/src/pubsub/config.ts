import type {
  Config,
  Credentials,
  Env,
  PartialConfig,
  ServiceAccountCredentials,
  Settings,
} from './types';
import type { Logger } from '@walkeros/core';
import { isLocalHost, isObject, StepError } from '@walkeros/core';
import { PubSub } from '@google-cloud/pubsub';

interface ResolvedClientConfig {
  projectId: string;
  credentials?: ServiceAccountCredentials;
  apiEndpoint?: string;
  emulatorMode?: boolean;
}

interface PartialPubSubSettings {
  client?: Settings['client'];
  projectId?: unknown;
  topic?: unknown;
  credentials?: Settings['credentials'];
  apiEndpoint?: Settings['apiEndpoint'];
  orderingKey?: Settings['orderingKey'];
  attributes?: Settings['attributes'];
}

/**
 * Validate and normalize the partial config into a runtime Config.
 *
 * Project ID precedence: when both `settings.projectId` and
 * `credentials.project_id` are set, the top-level `settings.projectId` wins.
 * This keeps the runtime publish target unambiguous.
 *
 * Mirrors BigQuery's getConfig: the env-injected (or default SDK) client
 * is constructed here so `Settings.client` is always populated before
 * push/destroy run.
 */
export function getConfig(
  partialConfig: PartialConfig = {},
  env: Env | undefined,
  logger: Logger.Instance,
): Config {
  const empty: PartialPubSubSettings = {};
  const settings: PartialPubSubSettings = partialConfig.settings ?? empty;
  const projectId =
    typeof settings.projectId === 'string' ? settings.projectId : '';
  const topic = typeof settings.topic === 'string' ? settings.topic : '';

  if (!projectId || !topic) {
    const missing = [
      ...(projectId ? [] : ['projectId']),
      ...(topic ? [] : ['topic']),
    ];
    throw new StepError(`Config settings ${missing.join(', ')} missing`, {
      code: 'config',
    });
  }

  const credentials = parseCredentials(
    resolveCredentials(partialConfig, logger),
  );

  // Build the client once: prefer pre-supplied settings.client, then env-
  // injected constructor (tests/DI), then the real SDK.
  let client = settings.client;
  if (!client) {
    const Constructor = env?.PubSub ?? PubSub;
    const clientOptions = buildClientOptions({
      projectId,
      credentials,
      apiEndpoint: settings.apiEndpoint,
    });
    client = new Constructor(clientOptions);
  }

  const settingsConfig: Settings = {
    ...settings,
    client,
    projectId,
    topic,
    credentials,
  };

  return { ...partialConfig, settings: settingsConfig };
}

/**
 * Resolve credentials with precedence `config.credentials ?? settings.credentials`.
 *
 * Uses `??` (not `||`) so an explicitly-set empty value surfaces as a misconfig
 * rather than silently falling through. Warns once per instance when the
 * deprecated `settings.credentials` path supplies the value; this runs at the
 * init-time read site (`getConfig`), so no module-level once-flag is needed.
 */
export function resolveCredentials(
  partialConfig: PartialConfig,
  logger: Logger.Instance,
): Credentials | undefined {
  if (partialConfig.credentials !== undefined) return partialConfig.credentials;
  const fromSettings = partialConfig.settings?.credentials;
  if (fromSettings !== undefined) {
    logger.warn('settings.credentials is deprecated; use config.credentials');
    return fromSettings;
  }
  return undefined;
}

export function parseCredentials(
  raw: Settings['credentials'],
): Settings['credentials'] {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') return raw;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // The parser's error quotes the credentials, so it is not kept as a cause.
    throw new StepError('Invalid credentials JSON', { code: 'config' });
  }
  if (!isServiceAccountCredentials(parsed))
    throw new StepError('Invalid credentials JSON', { code: 'config' });
  return parsed;
}

function isServiceAccountCredentials(
  value: unknown,
): value is ServiceAccountCredentials {
  if (!isObject(value)) return false;
  const candidate: { client_email?: unknown; private_key?: unknown } = value;
  return (
    typeof candidate.client_email === 'string' &&
    typeof candidate.private_key === 'string'
  );
}

/**
 * Resolve the constructor options for `new PubSub(...)`.
 *
 * Returns undefined when a pre-built `settings.client` is set; the caller
 * uses that client directly without invoking the SDK constructor.
 */
export function resolveClientConfig(
  settings: Settings,
): ResolvedClientConfig | undefined {
  if (settings.client) return undefined;
  return buildClientOptions({
    projectId: settings.projectId,
    credentials: settings.credentials,
    apiEndpoint: settings.apiEndpoint,
  });
}

interface ClientOptionsInput {
  projectId: string;
  credentials?: Settings['credentials'];
  apiEndpoint?: string;
}

/** Whether an endpoint (`localhost:8085`, with or without a scheme) is local. */
function isLocalEndpoint(endpoint: string): boolean {
  const url = /^https?:\/\//.test(endpoint) ? endpoint : `http://${endpoint}`;
  return URL.canParse(url) && isLocalHost(new URL(url).hostname);
}

/**
 * The SDK's client options. With an endpoint, `emulatorMode` is always set:
 * left out, the SDK takes every host outside googleapis.com for an emulator
 * and sends to it without TLS and without credentials.
 */
export function buildClientOptions(
  input: ClientOptionsInput,
): ResolvedClientConfig {
  const result: ResolvedClientConfig = { projectId: input.projectId };
  if (
    input.credentials !== undefined &&
    typeof input.credentials !== 'string'
  ) {
    result.credentials = input.credentials;
  }
  if (input.apiEndpoint) {
    result.apiEndpoint = input.apiEndpoint;
    result.emulatorMode = isLocalEndpoint(input.apiEndpoint);
  }
  return result;
}

export function isPubSubEnv(env: unknown): env is Env {
  if (!isObject(env)) return false;
  const candidate: { PubSub?: unknown } = env;
  return (
    candidate.PubSub === undefined || typeof candidate.PubSub === 'function'
  );
}
