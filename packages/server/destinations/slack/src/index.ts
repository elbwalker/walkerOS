import type { Destination, Settings, SlackClientMock } from './types';
import { StepError } from '@walkeros/core';
import { getConfig } from './config';
import { callBudget, push } from './push';

// Types
export * as DestinationSlack from './types';

export const destinationSlack: Destination = {
  type: 'slack',

  config: {},

  init({ config: partialConfig, logger, env }) {
    const config = getConfig(partialConfig, logger);
    const settings = config.settings!;

    // Webhook mode -- nothing to initialize.
    if (settings.webhookUrl) return config;

    // Web API mode -- prefer mock client from env (testing).
    const envClient = (env as { slackClient?: SlackClientMock } | undefined)
      ?.slackClient;
    if (envClient) return config;

    // Production path: lazily load @slack/web-api so webhook-only users
    // do not pay for the SDK import cost.
    try {
      const { WebClient } = require('@slack/web-api');
      // The SDK's own retry ends within config.timeout: a quarter of it per
      // request, two retries a tenth of it apart. A 429 fails the call at
      // once: waiting out Retry-After would post after the push failed.
      const { attempt, retries, wait } = callBudget(
        partialConfig.timeout,
        settings,
      );
      const options = { timeout: attempt, rejectRateLimitedCalls: true };
      settings._client = new WebClient(settings.token, {
        ...options,
        retryConfig: retries
          ? { retries, factor: 1, minTimeout: wait, maxTimeout: wait }
          : { retries: 0 },
      });
      // One attempt: the DM post when conversations.open left too little
      // time for the whole retry.
      settings._clientOnce = new WebClient(settings.token, {
        ...options,
        retryConfig: { retries: 0 },
      });
    } catch (err) {
      throw new StepError('Failed to initialize Slack WebClient', {
        code: 'config',
        cause: err,
      });
    }

    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },
};

export default destinationSlack;
