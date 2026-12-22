import type { Config, Env, Destination, PianoAnalytics } from './types';
import { isObject, mappedData, StepError, stepCall } from '@walkeros/core';
import { claimVendorAccount, getEnv, loadVendor } from '@walkeros/web-core';

// Types
export * as DestinationPiano from './types';

const SCRIPT_SRC = 'https://tag.aticdn.net/piano-analytics.js';

/**
 * The Piano SDK. It has no stub that replays calls, so a push waits for the
 * script `loadVendor` injected (`loadScript`), or finds `pa` on the page.
 * The script reads settings.options from its data-config when it starts;
 * site and collectDomain stay out, as every event sets its own.
 */
function vendor(config: Config, env?: Env) {
  const { options } = config.settings || {};
  return loadVendor(
    config.loadScript ? SCRIPT_SRC : undefined,
    () => resolvePa(env),
    {
      timeout: config.timeout,
      document: getEnv(env).document,
      attributes: {
        'data-config': JSON.stringify(isObject(options) ? options : {}),
      },
    },
  );
}

// SDK instances already configured, so setConfigurations runs once each.
const configured = new WeakSet<PianoAnalytics>();

export const destinationPiano: Destination = {
  type: 'piano',

  config: {},

  init({ config, env, logger }) {
    const { site, collectDomain, options } = config.settings || {};
    const missing = [
      site === undefined ? 'site' : undefined,
      !collectDomain ? 'collectDomain' : undefined,
    ].filter((key) => key !== undefined);
    if (missing.length)
      throw new StepError(
        `Piano Analytics needs settings ${missing.join(' and ')}`,
        { code: 'config' },
      );

    // The page runs one pa, so its options apply to every Piano destination
    claimVendorAccount(
      'piano',
      'every site',
      getEnv(env).document,
      isObject(options) ? options : {},
    );

    if (!config.loadScript && isObject(options) && Object.keys(options).length)
      logger.error(
        'Piano settings.options apply at the SDK start only with loadScript: without it, set them in window._pac before the SDK loads',
      );

    vendor(config, env);
  },

  async push(event, context) {
    const { config, env, rule } = context;
    const pa = await vendor(config, env).ready();
    const settings = config.settings;

    await stepCall(
      async () => {
        if (settings && !configured.has(pa)) {
          await pa.setConfigurations({
            site: settings.site,
            collectDomain: settings.collectDomain,
            ...(isObject(settings.options) ? settings.options : {}),
          });
          configured.add(pa);
        }

        if (!rule?.silent)
          await pa.sendEvent(
            event.name,
            mappedData(context, { object: true }).data ?? {},
            {
              onBeforeBuild: (_pa, model, next) => {
                model.setConfiguration('site', settings?.site);
                model.setConfiguration(
                  'collectDomain',
                  settings?.collectDomain,
                );
                next();
              },
            },
          );
      },
      'transport',
      'Piano Analytics call failed',
    );
  },
};

/**
 * Resolve the Piano `pa` SDK without casts: prefer the injected env (tests,
 * simulation), fall back to the browser global declared on `Window`.
 */
function resolvePa(env?: Env): PianoAnalytics | undefined {
  return (
    env?.window?.pa ?? (typeof window !== 'undefined' ? window.pa : undefined)
  );
}

export default destinationPiano;
