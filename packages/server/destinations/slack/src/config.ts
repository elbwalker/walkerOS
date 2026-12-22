import type { Logger } from '@walkeros/core';
import type { Config, PartialConfig, Settings } from './types';
import { StepError } from '@walkeros/core';

/** Rule settings a webhook cannot honour: it posts to its own channel only. */
const WEB_API_ONLY = ['channel', 'dm', 'ephemeral', 'user'] as const;

export function getConfig(
  partialConfig: PartialConfig = {},
  logger: Logger.Instance,
): Config {
  const settings: Partial<Settings> = partialConfig.settings || {};
  const { token, webhookUrl, channel } = settings;

  if (!token && !webhookUrl)
    throw new StepError(
      'Slack destination requires either token or webhookUrl',
      { code: 'config' },
    );
  if (token && webhookUrl)
    throw new StepError(
      'Slack destination accepts either token or webhookUrl, not both',
      { code: 'config' },
    );
  if (webhookUrl) {
    const rules = Object.values(partialConfig.mapping ?? {})
      .flatMap((actions) => Object.values(actions ?? {}))
      .flat();
    const misfits = WEB_API_ONLY.filter((key) =>
      rules.some((rule) => rule.settings?.[key] !== undefined),
    );
    if (misfits.length)
      throw new StepError(
        `Slack webhook mode cannot honour the rule settings ${misfits.join(', ')}`,
        { code: 'config' },
      );
  }
  // An advisory, not a failure: a push without a channel fails with config.
  if (token && !channel)
    logger.warn(
      'Slack destination has no default channel; every mapping rule must provide one',
    );

  return {
    ...partialConfig,
    settings,
  };
}
