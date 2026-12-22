import type {
  Config,
  Env,
  MixpanelClient,
  PartialConfig,
  Settings,
} from './types';
import type { Logger } from '@walkeros/core';
import { StepError } from '@walkeros/core';
import Mixpanel from 'mixpanel';

export function getConfig(
  partialConfig: PartialConfig = {},
  env: Env | undefined,
  logger: Logger.Instance,
): Config {
  const settings: Partial<Settings> = partialConfig.settings || {};
  const { apiKey } = settings;

  if (!apiKey)
    throw new StepError('Config settings apiKey missing', { code: 'config' });

  // Build SDK init options from settings
  const initOptions: Record<string, unknown> = {};
  if (settings.secret !== undefined) initOptions.secret = settings.secret;
  if (settings.host !== undefined) initOptions.host = settings.host;
  if (settings.protocol !== undefined) initOptions.protocol = settings.protocol;
  if (settings.keepAlive !== undefined)
    initOptions.keepAlive = settings.keepAlive;
  if (settings.geolocate !== undefined)
    initOptions.geolocate = settings.geolocate;
  if (settings.debug !== undefined) initOptions.debug = settings.debug;
  // Verbose answers carry Mixpanel's status, so a refusal fails the push.
  initOptions.verbose = settings.verbose ?? true;
  if (settings.test !== undefined) initOptions.test = settings.test;

  // Warn if useImport without secret
  if (settings.useImport && !settings.secret) {
    logger.warn(
      'Mixpanel useImport needs settings.secret for /import: the project token or the Project Secret',
    );
  }

  // Use Mixpanel from env if available, otherwise use real Mixpanel
  const MixpanelFactory = env?.Mixpanel || Mixpanel;
  const client = MixpanelFactory.init(
    apiKey,
    initOptions,
  ) as unknown as MixpanelClient;

  const settingsConfig: Settings = {
    ...settings,
    apiKey,
    client,
  };

  return { ...partialConfig, settings: settingsConfig };
}
