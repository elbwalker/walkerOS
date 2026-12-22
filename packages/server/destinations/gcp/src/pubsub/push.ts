import type {
  Mapping,
  PublishMessage,
  PushFn,
  Settings,
  TopicPublisher,
} from './types';
import type { Mapping as WalkerOSMapping, Collector } from '@walkeros/core';
import {
  getMappingValue,
  isDefined,
  mappedData,
  StepError,
  withoutRemoved,
} from '@walkeros/core';
import { retryBudget } from '@walkeros/server-core';

const NOT_FOUND_GRPC = 5;
const NOT_FOUND_HTTP = 404;
const PERMISSION_DENIED_GRPC = 7;
const UNAUTHENTICATED_GRPC = 16;
const PERMISSION_DENIED_HTTP = 403;
const UNAUTHENTICATED_HTTP = 401;

/**
 * The gRPC codes the Pub/Sub SDK itself retries a publish on (CANCELLED,
 * UNKNOWN, DEADLINE_EXCEEDED, RESOURCE_EXHAUSTED, ABORTED, INTERNAL,
 * UNAVAILABLE, its publisher client config). Any other gRPC code, such as
 * INVALID_ARGUMENT for an oversize message, fails the same way again.
 */
const RETRYABLE_GRPC = [1, 2, 4, 8, 10, 13, 14];

/** gRPC codes run from 0 to 16; a larger one is the HTTP status of a REST call. */
const MAX_GRPC_CODE = 16;

interface ErrorWithCode {
  code: number;
}

function hasNumericCode(err: unknown): err is ErrorWithCode {
  if (typeof err !== 'object' || err === null) return false;
  if (!('code' in err)) return false;
  const obj: { code?: unknown } = err;
  return typeof obj.code === 'number';
}

function isNotFound(err: unknown): boolean {
  return (
    hasNumericCode(err) &&
    (err.code === NOT_FOUND_GRPC || err.code === NOT_FOUND_HTTP)
  );
}

function isPermissionError(err: unknown): boolean {
  return (
    hasNumericCode(err) &&
    (err.code === PERMISSION_DENIED_GRPC ||
      err.code === UNAUTHENTICATED_GRPC ||
      err.code === PERMISSION_DENIED_HTTP ||
      err.code === UNAUTHENTICATED_HTTP)
  );
}

/**
 * A resolved mapping as the string Pub/Sub takes it, `undefined` without a
 * value; a number or a boolean goes as its text. A list or an object fails the
 * push: turned into a string (`x,y`, `[object Object]`), no subscriber's filter
 * would match it.
 */
function stringOf(
  name: string,
  value: unknown,
  plural: string,
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') return value;
  if (Number.isFinite(value) || typeof value === 'boolean')
    return String(value);
  const type = Array.isArray(value) ? 'list' : typeof value;
  throw new StepError(
    `Pub/Sub ${name} resolved to a ${type}; ${plural} are strings`,
    { code: 'missing-input' },
  );
}

/** The settings' attributes with the rule's over them, resolved per event. */
async function resolveAttributes(
  event: Parameters<PushFn>[0],
  base: WalkerOSMapping.Map | undefined,
  override: WalkerOSMapping.Map | undefined,
  collector: Collector.Instance,
): Promise<Record<string, string> | undefined> {
  const resolved: Record<string, unknown> = {};
  for (const [key, mapping] of [
    ...Object.entries(base ?? {}),
    ...Object.entries(override ?? {}),
  ]) {
    const value = await getMappingValue(event, mapping, { collector });
    if (value !== undefined && value !== null) resolved[key] = value;
  }

  const attributes: Record<string, string> = {};
  for (const [key, value] of Object.entries(resolved)) {
    const attribute = stringOf(`attribute ${key}`, value, 'attributes');
    if (attribute !== undefined) attributes[key] = attribute;
  }
  return Object.keys(attributes).length ? attributes : undefined;
}

function isResolvedSettings(value: unknown): value is Settings {
  if (typeof value !== 'object' || value === null) return false;
  const candidate: { client?: unknown; projectId?: unknown; topic?: unknown } =
    value;
  return (
    candidate.client !== undefined &&
    typeof candidate.projectId === 'string' &&
    candidate.projectId.length > 0 &&
    typeof candidate.topic === 'string' &&
    candidate.topic.length > 0
  );
}

function isMapping(value: unknown): value is Mapping {
  return typeof value === 'object' && value !== null;
}

// A silent rule has no message of its own: nothing to publish.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await publish(event, context);
};

const publish: PushFn = async function (event, context) {
  const { config, rule, collector, logger, id } = context;
  const settings = config.settings;
  if (!isResolvedSettings(settings))
    throw new StepError(
      'Pub/Sub settings missing or incomplete, init() not run',
      {
        code: 'not-ready',
      },
    );

  const mapped = mappedData(context);
  if (mapped.set && !isDefined(mapped.data)) {
    logger.debug('Data mapping resolved to nothing, nothing written', {
      event: event.name,
    });
    return;
  }

  const { client, projectId, topic: defaultTopic } = settings;

  const ruleSettings: Mapping = isMapping(rule?.settings) ? rule.settings : {};

  const topicName =
    typeof ruleSettings.topic === 'string' && ruleSettings.topic.length > 0
      ? ruleSettings.topic
      : defaultTopic;

  // Resolve ordering key: per-rule overrides settings default. Both are
  // Mapping.Value resolved against the event.
  const orderingValue =
    ruleSettings.orderingKey !== undefined
      ? ruleSettings.orderingKey
      : settings.orderingKey;
  const orderingKey =
    orderingValue === undefined
      ? undefined
      : stringOf(
          'ordering key',
          await getMappingValue(event, orderingValue, { collector }),
          'ordering keys',
        );

  // Merge attributes: settings default + per-rule overrides.
  const attributes = await resolveAttributes(
    event,
    settings.attributes,
    ruleSettings.attributes,
    collector,
  );

  // Serialize the publish body: the event, or the data a data mapping set.
  const body = mapped.set ? mapped.data : withoutRemoved(event, rule);
  const payload = Buffer.from(JSON.stringify(body));

  const message: PublishMessage = { data: payload };
  if (attributes) message.attributes = attributes;
  if (orderingKey) message.orderingKey = orderingKey;

  logger.debug('Pub/Sub publish', {
    topic: topicName,
    projectId,
    event: event.name,
  });

  // Setting messageOrdering on the topic options enables per-key ordering for
  // this publish. The SDK's own retry ends within config.timeout: a quarter of
  // it per attempt, a tenth between attempts, and a total deadline the SDK
  // stops retrying at.
  const { attempt, retries, wait } = retryBudget(config.timeout);
  let topicHandle: TopicPublisher | undefined;
  try {
    // `topic` answers synchronously; an injected client (tests, simulation)
    // may answer with a promise, so its answer is awaited.
    topicHandle = await client.topic(topicName, {
      messageOrdering: Boolean(orderingKey),
      gaxOpts: {
        timeout: attempt,
        retry: {
          backoffSettings: {
            initialRetryDelayMillis: wait,
            retryDelayMultiplier: 1,
            maxRetryDelayMillis: wait,
            initialRpcTimeoutMillis: attempt,
            rpcTimeoutMultiplier: 1,
            maxRpcTimeoutMillis: attempt,
            totalTimeoutMillis: (retries + 1) * attempt + retries * wait,
          },
        },
      },
    });
    await topicHandle.publishMessage(message);
  } catch (err) {
    // When a publish fails for an ordered key, the SDK halts subsequent
    // publishes for that key until resumePublishing is called. Resume
    // immediately so the next event for the same key is not blocked.
    if (orderingKey) {
      try {
        topicHandle?.resumePublishing(orderingKey);
      } catch (resumeErr) {
        logger.debug('Pub/Sub resumePublishing failed', {
          topic: topicName,
          error:
            resumeErr instanceof Error ? resumeErr.message : String(resumeErr),
        });
      }
    }

    // The collector reports it; the SDK error (with its `code`) stays the
    // cause. A missing topic and a denied publish are setup steps the
    // operator has to take, not retried.
    if (isNotFound(err))
      throw new StepError(
        `Pub/Sub topic "${topicName}" not found in project "${projectId}". ` +
          `Run "walkeros setup destination.${id}" to create it.`,
        { code: 'config', cause: err },
      );
    if (isPermissionError(err))
      throw new StepError(
        `Pub/Sub publish denied for topic "${topicName}". Grant the runtime ` +
          `service account roles/pubsub.publisher on this topic.`,
        { code: 'config', cause: err },
      );
    // Retryable as the SDK's own retry decides: by the gRPC code, or by the
    // HTTP status of a REST call; without a code, a transport failure.
    if (!hasNumericCode(err))
      throw new StepError('Pub/Sub publish failed', {
        code: 'transport',
        cause: err,
      });
    throw new StepError(`Pub/Sub publish failed (code ${err.code})`, {
      code: 'transport',
      ...(err.code > MAX_GRPC_CODE
        ? { status: err.code }
        : { retryable: RETRYABLE_GRPC.includes(err.code) }),
      cause: err,
    });
  }
};
