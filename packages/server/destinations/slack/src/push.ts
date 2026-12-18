import {
  mappedData,
  reportCause,
  resolveDestinationTimeout,
  StepError,
  stepId,
} from '@walkeros/core';
import { retryBudget, sendServer } from '@walkeros/server-core';
import type {
  Mapping,
  PartialConfig,
  PushFn,
  Settings,
  SlackBlock,
  SlackClientMock,
} from './types';
import { buildMessage, MAX_FIELD_TEXT } from './message';
import { rethrow } from './errors';

/** What a message carries: the text, the blocks, or both. */
type Content =
  | { blocks: SlackBlock[]; text?: string }
  | { text: string; blocks?: SlackBlock[] };

/** The thread fields Slack accepts together. */
type Thread =
  | { thread_ts: string; reply_broadcast: true }
  | { thread_ts?: string };

// A silent rule has no Slack message of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (event, ctx) {
  const { config, rule, env, collector, logger, id } = ctx;
  const settings = config.settings!;
  const ruleSettings: Partial<Mapping> = rule?.settings || {};

  const mapped = mappedData(ctx, { object: true });
  const message = buildMessage(
    event,
    settings,
    ruleSettings,
    mapped.set ? (mapped.data ?? {}) : undefined,
  );
  if (message.long?.length)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'mapping' },
      `Slack fields over ${MAX_FIELD_TEXT} characters`,
      { event: event.name, error: message.long.join(', ') },
      'warn',
    );

  // A message without text and blocks has nothing to show in Slack.
  const content: Content | undefined = message.blocks
    ? { blocks: message.blocks, text: message.text }
    : message.text
      ? { text: message.text }
      : undefined;
  if (!content)
    throw new StepError('Slack message has no text or blocks', {
      code: 'missing-input',
    });

  // Webhook mode
  if (settings.webhookUrl) {
    await pushWebhook(
      content,
      settings,
      ruleSettings,
      settings.webhookUrl,
      env,
      config,
    );
  } else {
    // Web API mode
    await pushWebApi(content, settings, ruleSettings, env, config);
  }
};

async function pushWebhook(
  message: Content,
  settings: Settings,
  rule: Partial<Mapping>,
  webhookUrl: string,
  env: { sendServer?: typeof sendServer } | undefined,
  config: Pick<PartialConfig, 'timeout'>,
): Promise<void> {
  const body = {
    ...(message.text ? { text: message.text } : {}),
    ...(message.blocks ? { blocks: message.blocks } : {}),
    unfurl_links: settings.unfurlLinks ?? false,
    unfurl_media: settings.unfurlMedia ?? false,
    mrkdwn: settings.mrkdwn ?? true,
    ...thread(rule, settings),
  };

  const send = env?.sendServer || sendServer;
  await send(webhookUrl, JSON.stringify(body), { timeout: config.timeout });
}

async function pushWebApi(
  message: Content,
  settings: Settings,
  rule: Partial<Mapping>,
  env: { slackClient?: SlackClientMock } | undefined,
  config: Pick<PartialConfig, 'timeout'>,
): Promise<void> {
  let client = env?.slackClient || settings._client;
  const clientOnce = env?.slackClient || settings._clientOnce;
  const deadline = Date.now() + resolveDestinationTimeout(config.timeout);

  if (!client || !clientOnce)
    throw new StepError('Slack WebClient not initialized', {
      code: 'not-ready',
    });

  // Resolve target channel
  let channel = rule.channel ?? settings.channel;

  // DM path: open DM channel first
  if (rule.dm) {
    if (!rule.user)
      throw new StepError('Slack DM requires `mapping.settings.user`', {
        code: 'config',
      });
    const opened = await client.conversations
      .open({ users: rule.user })
      .catch(rethrow);
    const dmChannel = opened.channel?.id;
    if (!dmChannel)
      throw new StepError('Slack conversations.open returned no channel id', {
        code: 'transport',
        retryable: false,
      });
    channel = dmChannel;
    // The post must end inside config.timeout: with the whole retry while
    // it fits, else with one attempt, else not at all.
    const left = deadline - Date.now();
    const budget = callBudget(config.timeout, settings);
    if (left < budget.total) {
      if (left < budget.attempt)
        throw new StepError('Slack DM: no time left to post', {
          code: 'timeout',
        });
      client = clientOnce;
    }
  }

  if (!channel)
    throw new StepError(
      'Slack push requires a channel (set settings.channel or mapping.settings.channel)',
      { code: 'config' },
    );

  const baseArgs = {
    channel,
    ...message,
    unfurl_links: settings.unfurlLinks ?? false,
    unfurl_media: settings.unfurlMedia ?? false,
    mrkdwn: settings.mrkdwn ?? true,
    ...thread(rule, settings),
  };

  // Ephemeral path
  if (rule.ephemeral) {
    if (!rule.user)
      throw new StepError('Slack ephemeral requires `mapping.settings.user`', {
        code: 'config',
      });
    await client.chat
      .postEphemeral({ ...baseArgs, user: rule.user })
      .catch(rethrow);
  } else {
    await client.chat.postMessage(baseArgs).catch(rethrow);
  }
}

/** The thread a message replies in; a broadcast only on a reply. */
function thread(rule: Partial<Mapping>, settings: Settings): Thread {
  const threadTs = rule.threadTs ?? settings.threadTs;
  if (!threadTs) return {};
  return rule.replyBroadcast
    ? { thread_ts: threadTs, reply_broadcast: true }
    : { thread_ts: threadTs };
}

/** The retry of the full WebClient: per attempt, retries, wait, and total. */
export function callBudget(
  timeout: number | undefined,
  settings: Pick<Settings, 'retryConfig'>,
): { attempt: number; retries: number; wait: number; total: number } {
  const budget = retryBudget(timeout);
  const retries = settings.retryConfig === 'none' ? 0 : budget.retries;
  const total = (retries + 1) * budget.attempt + retries * budget.wait;
  return { ...budget, retries, total };
}
