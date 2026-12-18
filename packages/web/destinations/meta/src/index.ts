import type {
  Config,
  DataProcessingOptions,
  Destination,
  Env,
  Settings,
} from './types';
import { SCRIPT_SRC, setup } from './setup';
import {
  getGrantedConsent,
  isObject,
  mappedData,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import { getEnv, loadVendor } from '@walkeros/web-core';

// Types
export * as DestinationMeta from './types';

/**
 * The script `loadVendor` injects with `loadScript`. fbq replays its own stub,
 * so it is called synchronously and only a failed script is reported.
 */
function vendor(config: Config, env?: Env) {
  return loadVendor(
    config.loadScript ? SCRIPT_SRC : undefined,
    () => getEnv<Env>(env).window.fbq,
    { timeout: config.timeout, document: getEnv<Env>(env).document },
  );
}

/** The fbq stub or library, or a StepError when it is not there. */
function pixel(env?: Env): facebook.Pixel.Event {
  const { fbq } = getEnv<Env>(env).window;
  if (!fbq)
    throw new StepError('Meta Pixel not ready: window.fbq is missing', {
      code: 'vendor-not-ready',
    });
  return fbq;
}

/** Meta's documented Limited Data Use shape, a protection setting. */
function isDataProcessingOptions(
  value: unknown,
): value is DataProcessingOptions {
  const number = (part: unknown) =>
    part === undefined || typeof part === 'number';
  return (
    isObject(value) &&
    Array.isArray(value.options) &&
    value.options.every((option) => option === 'LDU') &&
    number(value.country) &&
    number(value.state)
  );
}

export const destinationMeta: Destination = {
  type: 'meta-pixel',

  config: {},

  async init({ config, env }) {
    // A copy, so the runtime state below is not written onto the live settings
    const settings: Partial<Settings> = { ...config.settings };
    const { pixelId, autoConfig, dataProcessingOptions } = settings;
    if (!pixelId)
      throw new StepError('Meta Pixel needs settings.pixelId', {
        code: 'config',
      });
    if (
      dataProcessingOptions !== undefined &&
      !isDataProcessingOptions(dataProcessingOptions)
    )
      throw new StepError(
        "Meta Pixel dataProcessingOptions is not { options: ['LDU'] or [], country?: number, state?: number }",
        { code: 'config' },
      );

    // The fbq stub first, so calls queue until fbevents.js replays them
    setup(env);
    vendor(config, env);

    const fbq = pixel(env);
    // Meta reads its privacy options before init
    const dpo = dataProcessingOptions;
    await stepCall(
      () =>
        Promise.all([
          dpo &&
            (dpo.country === undefined && dpo.state === undefined
              ? fbq('dataProcessingOptions', dpo.options)
              : fbq(
                  'dataProcessingOptions',
                  dpo.options,
                  dpo.country,
                  dpo.state,
                )),
          autoConfig === false && fbq('set', 'autoConfig', false, pixelId),
          fbq('init', pixelId),
        ]),
      'vendor-not-ready',
      'Meta Pixel init call failed',
    );

    return { ...config, settings: { ...settings, pixelId, _state: {} } };
  },

  async push(event, context) {
    const { config, rule = {}, env, collector, logger, id } = context;
    vendor(config, env).check();
    const fbq = pixel(env);
    const { pixelId = '', _state } = config.settings || {};
    const { track, trackCustom } = rule.settings || {};

    // page view
    if (event.name === 'page view' && !rule.settings) {
      // Define a custom mapping
      event.name = 'PageView';
    }

    const eventName = track || trackCustom || event.name;

    if (!rule.silent) {
      await stepCall(
        () =>
          fbq(
            trackCustom ? 'trackSingleCustom' : 'trackSingle',
            pixelId,
            String(eventName),
            mappedData(context, { object: true }).data ?? {},
            { eventID: event.id },
          ),
        'transport',
        'Meta Pixel call failed',
      );
      // An event that carries its own consent still reaches the destination
      // after a revocation; the pixel it was handed to is paused.
      if (_state?.consent === 'revoke')
        reportCause(
          collector,
          logger,
          { step: stepId('destination', id), code: 'not-sent' },
          'Meta pixel is paused by a consent revoke: Meta holds or drops this fire',
          { event: event.name },
        );
    }
  },

  // The destination's required consent decides, as it gates the pushes: a
  // revocation pauses the pixel's own fires, a grant resumes them.
  async on(type, { config, data, env, collector }) {
    const required = config.consent;
    if (type !== 'consent' || !required || !isObject(data)) return;
    if (!Object.keys(required).some((key) => key in data)) return;

    const granted = getGrantedConsent(required, collector.consent) !== false;
    const { fbq } = getEnv(env).window;
    if (typeof fbq !== 'function') return;

    await stepCall(
      () => fbq('consent', granted ? 'grant' : 'revoke'),
      'consent-not-applied',
      'Meta Pixel did not take the consent update',
    );
    // The pixel's state, reported by push; no consent decision of its own
    const { settings } = config;
    if (isObject(settings) && isObject(settings._state))
      settings._state.consent = granted ? 'grant' : 'revoke';
  },
};

export default destinationMeta;
