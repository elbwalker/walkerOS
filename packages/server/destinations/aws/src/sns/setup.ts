import type { DestinationServer } from '@walkeros/server-core';
import type { Env, SendClient, Setup, SetupSubscription, Types } from './types';
import type { LifecycleContext } from '@walkeros/core';
import {
  CreateTopicCommand,
  GetTopicAttributesCommand,
  SetSubscriptionAttributesCommand,
  SetTopicAttributesCommand,
  SubscribeCommand,
  TagResourceCommand,
} from '@aws-sdk/client-sns';
import { isObject, resolveSetup } from '@walkeros/core';
import {
  DEFAULT_REGION,
  firstString,
  isHandlerInstance,
  loadSdkRegion,
  parseTopicArn,
} from '../lib/client';
import { parseCredentials } from '../lib/credentials';
import type { DeliveryTarget } from '../lib/errors';
import type { CallerIdentity, ClientOptions } from './lib/sns';
import { createSnsClient, createStsClient, getCallerIdentity } from './lib/sns';

// Setup is wired to the destination's `setup` slot which uses the broader
// `DestinationServer.Config<Types>` (settings is optional). We runtime-narrow
// instead of using the local Config alias so the assignment in index.ts
// type-checks without contravariance issues.
type WideConfig = DestinationServer.Config<Types>;

// No region default here: an unset `setup.region` falls through to the
// runtime region order, so setup and publish target the same region.
export const DEFAULT_SETUP: Required<Pick<Setup, 'fifoTopic'>> & Setup = {
  fifoTopic: false,
};

/** The keys of `SetupSchema` (a test pins them), checked without zod at runtime. */
export const SETUP_KEYS = [
  'region',
  'displayName',
  'fifoTopic',
  'kmsMasterKeyId',
  'tags',
  'subscriptions',
];

export interface SetupResult {
  topicArn: string;
  /** True when the GetTopicAttributes probe returned 404 (topic absent before this run). */
  topicCreated: boolean;
  /** Topic attributes that changed, plus the subscription attributes set. */
  attributesApplied: number;
  tagsApplied: number;
  subscriptionsCreated: number;
}

// Module-level caller-identity cache so re-running setup in the same process
// is a no-op for the STS GetCallerIdentity call. Keyed by region (in case
// future versions support cross-region setup in one process).
const identityCache: Map<string, CallerIdentity> = new Map();

/** Test-only: clear the caller-identity cache between test cases. */
export function __resetAccountIdCache(): void {
  identityCache.clear();
}

interface AwsErrorMeta {
  name?: string;
  $metadata?: { httpStatusCode?: number };
}

function isAwsError(err: unknown): err is AwsErrorMeta {
  return typeof err === 'object' && err !== null;
}

function isNotFound(err: unknown): boolean {
  if (!isAwsError(err)) return false;
  if (err.name === 'NotFoundException' || err.name === 'NotFound') return true;
  if (err.$metadata && err.$metadata.httpStatusCode === 404) return true;
  return false;
}

function resolveTopicName(name: string, fifo: boolean): string {
  if (fifo) {
    if (name.endsWith('.fifo')) return name;
    return `${name}.fifo`;
  }
  if (name.endsWith('.fifo')) {
    throw new Error(
      `FIFO suffix '.fifo' on standard topic name '${name}'. Set setup.fifoTopic: true or rename the topic.`,
    );
  }
  return name;
}

/**
 * Account id and partition of the setup credentials, from STS once per region.
 * The partition (aws, aws-cn, aws-us-gov) comes from the caller ARN, so the
 * candidate topic ARN is right outside the standard partition too.
 */
async function getIdentity(
  env: Env | undefined,
  options: ClientOptions,
  target: DeliveryTarget,
): Promise<CallerIdentity> {
  const cached = identityCache.get(options.region);
  if (cached) return cached;
  const stsClient = createStsClient(env, options);
  try {
    const identity = await getCallerIdentity(stsClient, env, target);
    identityCache.set(options.region, identity);
    return identity;
  } finally {
    stsClient.destroy?.();
  }
}

/** The ARN an answer carries under `key`. */
function arnOf(res: unknown, key: 'TopicArn' | 'SubscriptionArn'): string {
  const arn = isObject(res) ? res[key] : undefined;
  if (typeof arn === 'string') return arn;
  throw new Error(`SNS answered without a ${key}`);
}

function buildSubscribeAttributes(
  sub: SetupSubscription,
): Record<string, string> {
  const attrs: Record<string, string> = {};
  if (sub.rawMessageDelivery !== undefined) {
    attrs.RawMessageDelivery = String(sub.rawMessageDelivery);
  }
  if (sub.filterPolicy !== undefined) {
    attrs.FilterPolicy = JSON.stringify(sub.filterPolicy);
  }
  if (sub.deadLetterTargetArn !== undefined) {
    attrs.RedrivePolicy = JSON.stringify({
      deadLetterTargetArn: sub.deadLetterTargetArn,
    });
  }
  return attrs;
}

/** What SNS answers for an endpoint that is subscribed with other attributes. */
function subscribedOtherwise(error: unknown): boolean {
  return (
    error instanceof Error &&
    /already exists with different attributes/i.test(error.message)
  );
}

/**
 * Subscribes each declared endpoint and answers how many attributes it wrote.
 * They go with the `Subscribe` call, so a new endpoint never receives an event
 * its filter would hold back. SNS refuses them for an endpoint that is
 * subscribed with others: there each is set on the subscription instead.
 */
async function applyDeclaredSubscriptions(
  client: SendClient,
  env: Env | undefined,
  topicArn: string,
  declared: SetupSubscription[],
): Promise<number> {
  const Subscribe = env?.AWS?.SubscribeCommand ?? SubscribeCommand;
  const SetAttributes =
    env?.AWS?.SetSubscriptionAttributesCommand ??
    SetSubscriptionAttributesCommand;
  let applied = 0;
  for (const sub of declared) {
    const attributes = buildSubscribeAttributes(sub);
    const entries = Object.entries(attributes);
    const input = {
      TopicArn: topicArn,
      Protocol: sub.protocol,
      Endpoint: sub.endpoint,
    };
    try {
      await client.send(
        new Subscribe(
          entries.length ? { ...input, Attributes: attributes } : input,
        ),
      );
    } catch (error) {
      if (!subscribedOtherwise(error)) throw error;
      const SubscriptionArn = arnOf(
        await client.send(
          new Subscribe({ ...input, ReturnSubscriptionArn: true }),
        ),
        'SubscriptionArn',
      );
      for (const [AttributeName, AttributeValue] of entries)
        await client.send(
          new SetAttributes({ SubscriptionArn, AttributeName, AttributeValue }),
        );
    }
    applied += entries.length;
  }
  return applied;
}

export async function setup(
  ctx: LifecycleContext<WideConfig, Env | undefined>,
): Promise<SetupResult | undefined> {
  const { config, env, logger } = ctx;
  const merged = resolveSetup(config.setup, DEFAULT_SETUP);
  if (!merged) {
    logger.debug('setup: skipped (config.setup is false or unset)');
    return;
  }
  const unknown = Object.keys(merged).filter(
    (key) => !SETUP_KEYS.includes(key),
  );
  if (unknown.length > 0) {
    logger.throw(`setup: unknown keys in config.setup: ${unknown.join(', ')}`);
    return;
  }

  const settings = config.settings ?? {};
  const arn = settings.topicArn ? parseTopicArn(settings.topicArn) : undefined;
  const topicName = settings.topicName ?? arn?.name;
  if (!topicName) {
    logger.throw(
      'setup: settings.topicName (or settings.topicArn) is required. There is no safe default for the SNS topic name.',
    );
    return;
  }

  const sdkRegion =
    typeof settings.config?.region === 'string'
      ? settings.config.region
      : undefined;
  const region =
    firstString(
      merged.region,
      settings.region,
      arn?.region,
      sdkRegion,
      await loadSdkRegion(),
    ) ?? DEFAULT_REGION;
  const fifo = merged.fifoTopic ?? false;
  const finalName = resolveTopicName(topicName, fifo);
  if (fifo && finalName !== topicName) {
    logger.info(
      `setup: appended .fifo suffix to FIFO topic name '${topicName}' -> '${finalName}'`,
    );
  }

  // Topic-existence probe via candidate ARN derived from STS account ID.
  const options: ClientOptions = {
    region,
    config: settings.config,
    credentials: parseCredentials(config.credentials),
    timeout: config.timeout,
  };
  const client = settings.client ?? createSnsClient(env, options);
  // A client setup built is closed on every path, unless something in it is
  // the user's (their client, or their request handler instance).
  const closesClient =
    !settings.client && !isHandlerInstance(settings.config?.requestHandler);

  try {
    const { accountId, partition } = await getIdentity(env, options, {
      service: 'SNS',
      resource: finalName,
      region,
      id: ctx.id,
    });
    const candidateArn = `arn:${partition}:sns:${region}:${accountId}:${finalName}`;

    let topicCreated = false;
    let current: Record<string, unknown> = {};
    try {
      const Command =
        env?.AWS?.GetTopicAttributesCommand ?? GetTopicAttributesCommand;
      const probe = await client.send(new Command({ TopicArn: candidateArn }));
      if (isObject(probe) && isObject(probe.Attributes))
        current = probe.Attributes;
    } catch (err) {
      if (isNotFound(err)) {
        topicCreated = true;
      } else {
        throw err;
      }
    }

    const attributes: Record<string, string> = {};
    if (fifo) {
      attributes.FifoTopic = 'true';
      attributes.ContentBasedDeduplication = 'true';
    }
    if (merged.displayName !== undefined)
      attributes.DisplayName = merged.displayName;
    if (merged.kmsMasterKeyId !== undefined)
      attributes.KmsMasterKeyId = merged.kmsMasterKeyId;

    const Tags = Object.entries(merged.tags ?? {}).map(([Key, Value]) => ({
      Key,
      Value,
    }));

    // A new topic takes the declared state in its CreateTopic call. For a
    // topic that exists, CreateTopic answers the ARN and writes none of it, so
    // each changed attribute and the tags go in calls of their own.
    let topicArn = candidateArn;
    const changed = Object.entries(attributes).filter(
      ([name, value]) => current[name] !== value,
    );
    if (topicCreated) {
      const Command = env?.AWS?.CreateTopicCommand ?? CreateTopicCommand;
      topicArn = arnOf(
        await client.send(
          new Command({
            Name: finalName,
            ...(changed.length ? { Attributes: attributes } : {}),
            ...(Tags.length ? { Tags } : {}),
          }),
        ),
        'TopicArn',
      );
      logger.info('setup: topic created', { topicArn, region });
    } else {
      const SetAttributes =
        env?.AWS?.SetTopicAttributesCommand ?? SetTopicAttributesCommand;
      for (const [AttributeName, AttributeValue] of changed)
        await client.send(
          new SetAttributes({
            TopicArn: topicArn,
            AttributeName,
            AttributeValue,
          }),
        );
      if (Tags.length) {
        const Command = env?.AWS?.TagResourceCommand ?? TagResourceCommand;
        await client.send(new Command({ ResourceArn: topicArn, Tags }));
      }
      logger.debug('setup: topic exists; declared state applied', {
        topicArn,
        region,
      });
    }

    const subscriptions = merged.subscriptions ?? [];
    const subscriptionAttributes = await applyDeclaredSubscriptions(
      client,
      env,
      topicArn,
      subscriptions,
    );

    return {
      topicArn,
      topicCreated,
      attributesApplied: changed.length + subscriptionAttributes,
      tagsApplied: Tags.length,
      subscriptionsCreated: subscriptions.length,
    };
  } finally {
    if (closesClient) client.destroy?.();
  }
}
