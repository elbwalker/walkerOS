import type { WalkerOS } from '@walkeros/core';
import {
  getGrantedConsent,
  mappedData,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import { getEnv } from '@walkeros/web-core';
import {
  DEFAULT_CONSENT_MODE_MAPPING,
  consentModeParameters,
  normalizeEventName,
  resolveConsentMode,
} from '@walkeros/transformer-ga4';
import type { D8aConfigParams, D8aFn } from '@d8a-tech/wt';
import { installD8a } from '@d8a-tech/wt';
import type { ConsentMapping, Destination, Settings } from './types';
import { getData } from './mapping';

export * as DestinationD8a from './types';

const DEFAULT_GLOBAL_NAME = 'd8a';
const DEFAULT_DATA_LAYER_NAME = 'd8aLayer';

// Each tracker global keeps its own consent state: the globals that got their
// denied default, and the destination id that started each.
const defaultSent = new Set<string>();
const trackers = new Map<string, string>();

export function resetConsentState(): void {
  defaultSent.clear();
  trackers.clear();
}

function getD8a(
  windowRef: Window & Record<string, unknown>,
  name: string,
): D8aFn {
  return windowRef[name] as D8aFn;
}

/** The installed d8a function, or a StepError when it is not there. */
function requireD8a(
  windowRef: Window & Record<string, unknown>,
  name: string,
): D8aFn {
  const d8a = getD8a(windowRef, name);
  if (typeof d8a !== 'function')
    throw new StepError(`d8a not ready: window.${name} is missing`, {
      code: 'vendor-not-ready',
    });
  return d8a;
}

function buildConfigParams(settings: Partial<Settings>): D8aConfigParams {
  const {
    property_id: _property_id,
    como: _como,
    data: _data,
    dataLayerName: _dataLayerName,
    globalName: _globalName,
    gtagDataLayerName: _gtagDataLayerName,
    snakeCase: _snakeCase,
    ...configParams
  } = settings;

  return {
    site_search_enabled: false,
    outbound_clicks_enabled: false,
    file_downloads_enabled: false,
    ...configParams,
  };
}

export const destinationD8a: Destination = {
  type: 'd8a',

  config: { settings: {} },

  async init({ config, env, id, logger }) {
    const settings = config.settings || {};
    const { property_id, server_container_url } = settings;

    const missing = [
      ...(property_id ? [] : ['settings.property_id']),
      ...(server_container_url ? [] : ['settings.server_container_url']),
    ];
    if (missing.length)
      throw new StepError(`d8a needs ${missing.join(' and ')}`, {
        code: 'config',
      });

    const { window } = getEnv(env);
    const globalName = settings.globalName || DEFAULT_GLOBAL_NAME;
    const dataLayerName = settings.dataLayerName || DEFAULT_DATA_LAYER_NAME;
    const installD8aFn = env?.installD8a || installD8a;

    // An own gtag layer, so the tracker follows only the consent this
    // destination sends
    installD8aFn({
      windowRef: window,
      globalName,
      dataLayerName,
      gtagDataLayerName: settings.gtagDataLayerName || dataLayerName + 'Gtag',
    });

    const other = trackers.get(globalName);
    if (other === undefined) trackers.set(globalName, id);
    else if (other !== id)
      logger.warn(`d8a destinations share the tracker window.${globalName}`, {
        globalName,
        other,
      });

    const d8a = requireD8a(
      window as Window & Record<string, unknown>,
      globalName,
    );
    await stepCall(
      () => d8a('js', new Date()),
      'vendor-not-ready',
      'd8a init call failed',
    );
    await stepCall(
      () => d8a('config', property_id, buildConfigParams(settings)),
      'vendor-not-ready',
      'd8a config call failed',
    );

    return config;
  },

  async push(event, context) {
    const { config, rule, env, collector } = context;
    // A silent rule sends no d8a event
    if (!rule?.silent) {
      const settings = config.settings || {};
      const { data } = mappedData(context, { object: true });
      const eventParams = await getData(event, data, rule, settings, collector);

      // The event's own page, not the one the tracker reads when it flushes
      if (
        eventParams.page_location === undefined &&
        !settings.page_location &&
        event.source.url
      )
        eventParams.page_location = event.source.url;
      eventParams.send_to = settings.property_id;

      const eventName = normalizeEventName(
        event.name,
        settings.snakeCase !== false,
      );
      const { window } = getEnv(env);
      const globalName = settings.globalName || DEFAULT_GLOBAL_NAME;
      const d8a = requireD8a(
        window as Window & Record<string, unknown>,
        globalName,
      );

      await stepCall(
        () => d8a('event', eventName, eventParams),
        'transport',
        'd8a event call failed',
      );
    }
  },

  async on(type, context) {
    if (type !== 'consent' || !context.data) return;

    const settings = (context.config?.settings || {}) as Partial<Settings>;
    const { como = true } = settings;
    if (!como) return;

    const { window } = getEnv(context.env);
    const globalName = settings.globalName || DEFAULT_GLOBAL_NAME;
    const d8a = getD8a(window as Window & Record<string, unknown>, globalName);
    if (!d8a) return;

    const consent = context.data as WalkerOS.Consent;
    const consentMapping: ConsentMapping =
      como === true ? DEFAULT_CONSENT_MODE_MAPPING : como;

    const defaults = defaultSent.has(globalName)
      ? []
      : consentModeParameters(consentMapping);

    // The command carries only the changed groups; a parameter is decided
    // from the whole consent state, granted only when every group mapped to
    // it is granted.
    const state = { ...context.collector.consent, ...consent };
    const d8aConsent = resolveConsentMode(consentMapping, state, consent);
    const update = Object.keys(d8aConsent).length > 0;

    // Default and update in one tick, so the tracker never runs on the
    // default alone.
    if (defaults.length || update)
      await stepCall(
        () => {
          if (defaults.length) {
            d8a(
              'consent',
              'default',
              Object.fromEntries(defaults.map((param) => [param, 'denied'])),
            );
            defaultSent.add(globalName);
          }
          if (update) d8a('consent', 'update', d8aConsent);
        },
        'consent-not-applied',
        'd8a did not take the consent change',
      );

    // d8a answers each analytics_storage change with a ping of its own.
    const required = context.config.consent;
    if (
      d8aConsent.analytics_storage === 'denied' &&
      required &&
      Object.keys(required).some((key) => key in consent) &&
      getGrantedConsent(required, state) === false
    )
      reportCause(
        context.collector,
        context.logger,
        {
          step: stepId('destination', context.id),
          code: 'consent-not-applied',
        },
        'd8a sends a consent ping when analytics_storage changes: d8a offers no switch to stop it',
        { event: 'walker consent' },
        'warn',
      );
  },
};

export default destinationD8a;
