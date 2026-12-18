import type { WalkerOS, On, Collector, Logger } from '@walkeros/core';
import type { Settings, Destination, Env, Config, ReportParam } from './types';
import { initGA4, pushGA4Event } from './ga4';
import { initAds, pushAdsEvent, resolveUserData } from './ads';
import { initGTM, pushGTMEvent } from './gtm';
import { defaultDataLayer, gtmVendor } from './gtm/config';
import { getData } from './shared/mapping';
import {
  buildDefaultConsent,
  hasConsentSignal,
  resolveConsentMapping,
  unmappedParameters,
} from './shared/consent';
import { checkGtag, initializeGtag, layerGtag } from './shared/gtag';
import { hasTool, TOOL_PATHS } from './shared/tools';
import {
  isObject,
  mappedData,
  reportCause,
  stepCall,
  stepId,
  StepError,
  withoutRemoved,
} from '@walkeros/core';
import { getEnv } from '@walkeros/web-core';
import { resolveConsentMode } from '@walkeros/transformer-ga4';

// Types
export * as DestinationGtag from './types';

// Track whether default consent has been set
let defaultConsentSet = false;

// The page's gtag destinations with Google Ads, by id, to whether each runs
// enhanced conversions: user_data is page-wide, so one's reaches the other's.
const adsDestinations = new Map<string, boolean>();

// For testing: allow resetting consent state
export function resetConsentState(): void {
  defaultConsentSet = false;
  adsDestinations.clear();
}

/** A gtag on the renamed GTM data layer, which reads no window.dataLayer. */
function renamedLayer(
  settings: Partial<Settings>,
  env: Env | undefined,
): Gtag.Gtag | undefined {
  const name = settings.gtm?.dataLayer;
  if (!name || name === defaultDataLayer) return undefined;
  return layerGtag(getEnv<Env>(env).window, name);
}

// Establish the Consent Mode v2 denied baseline BEFORE any tool's config call,
// per Google's required ordering. Gated on the destination's OWN config: a
// consent signal (config.consent set, or como_advanced) and como !== false.
// Idempotent via defaultConsentSet (consent state is window-global).
function setupConsentDefault(
  config: Config,
  env: Env | undefined,
  layer: Gtag.Gtag | undefined,
): unknown[] {
  const settings = config.settings || {};
  if (defaultConsentSet) return [];
  if (!hasConsentSignal(config.consent, settings)) return [];

  const defaultConsent = buildDefaultConsent(settings);
  if (!defaultConsent) return []; // como:false

  const { window } = getEnv<Env>(env);
  const gtag = initializeGtag(window); // ensure stub exists before any config
  if (!gtag) return [];

  // defaultConsentSet is set by the caller once this call settled.
  return [gtag, layer].map((g) => g?.('consent', 'default', defaultConsent));
}

/** The privacy settings, each set after the consent default, before config. */
function privacySets(
  settings: Partial<Settings>,
  env: Env | undefined,
  layer: Gtag.Gtag | undefined,
): unknown[] {
  const { window } = getEnv<Env>(env);
  const calls: unknown[] = [];
  for (const key of ['ads_data_redaction', 'url_passthrough'] as const) {
    const value = settings[key];
    if (value === undefined) continue;
    for (const g of [initializeGtag(window), layer])
      calls.push(g?.('set', key, value));
  }
  return calls;
}

/**
 * Throws `vendor-not-loaded` once a script the destination loaded failed:
 * gtag replays its stub, so events before that go out as usual. Answers
 * whether gtag.js came from googletagmanager.com after ga4.scriptSrc failed.
 */
function checkScripts(config: Config, env?: Env): boolean {
  const { settings = {}, loadScript, timeout } = config;
  const { ga4, ads, gtm } = settings;
  if (!loadScript) return false;
  const fellBack =
    !!ga4?.measurementId &&
    ga4.init !== false &&
    checkGtag(ga4.measurementId, ga4.scriptSrc, timeout, env);
  if (ads?.conversionId) checkGtag(ads.conversionId, undefined, timeout, env);
  if (gtm?.containerId) gtmVendor(gtm, timeout, env).check();
  return fellBack;
}

export const destinationGtag: Destination = {
  type: 'google-gtag',

  config: { settings: {} },

  async init({ config, env, logger, id }) {
    const { settings = {}, loadScript, timeout } = config;
    const { ga4, ads, gtm } = settings;

    // Fail if no tools are configured
    if (!hasTool(settings))
      throw new StepError(`Config settings ${TOOL_PATHS} missing`, {
        code: 'config',
      });

    const parameters = unmappedParameters(settings);
    if (parameters.length)
      logger.warn('Consent Mode parameters no consent group maps stay denied', {
        parameters,
      });

    if (ads?.conversionId) {
      const enhanced = !!ads.enhancedConversions;
      for (const [other, otherEnhanced] of adsDestinations)
        if (other !== id && otherEnhanced !== enhanced)
          logger.warn(
            'Google Ads user_data is page-wide, shared with another gtag destination',
            { other },
          );
      adsDestinations.set(id, enhanced);
    }

    const layer = renamedLayer(settings, env);

    // Observe gtag's origin BEFORE anything (including the consent default)
    // installs a stub, so a later `js` is only sent if walkerOS bootstrapped.
    const gtagExternal = !!getEnv<Env>(env).window.gtag;

    let defaultSent = false;
    await stepCall(
      () => {
        // Emit the denied consent default before any tool's config call.
        const defaultCall = setupConsentDefault(config, env, layer);
        defaultSent = defaultCall.length > 0;
        return Promise.all([
          ...defaultCall,
          ...privacySets(settings, env, layer),
          // Initialize GA4 if configured
          ...(ga4?.measurementId
            ? initGA4(ga4, loadScript, env, logger, gtagExternal, timeout)
            : []),
          // Initialize Google Ads if configured
          ...(ads?.conversionId
            ? initAds(ads, loadScript, env, logger, gtagExternal, timeout)
            : []),
          // Initialize GTM if configured
          ...(gtm?.containerId
            ? initGTM(gtm, loadScript, env, logger, timeout)
            : []),
        ]);
      },
      'vendor-not-ready',
      'Google tag did not take its setup calls',
    );
    // Only a default gtag took counts: a failed init sends it again.
    if (defaultSent) defaultConsentSet = true;

    return config;
  },

  async push(event, context) {
    const { config, rule = {}, env, collector, logger, id } = context;
    // One line per cause through the collector's cause log; the context names
    // the mapping key, never its value.
    const report: ReportParam = (message, ctx, level, code = 'mapping') =>
      reportCause(
        collector,
        logger,
        { step: stepId('destination', id), code },
        message,
        { event: event.name, ...ctx },
        level,
      );
    if (checkScripts(config, env))
      report(
        'gtag.js did not load from ga4.scriptSrc; it loads from googletagmanager.com',
        {},
        'warn',
        'vendor-not-loaded',
      );
    const { settings = {} } = config;
    const { ga4, ads, gtm } = settings;
    const eventMapping = rule.settings || {};

    // The collector's data as it is; each tool lays its own data over it
    const { set, data } = mappedData(context, { object: true });
    const ga4Data = await getData(event, data, rule, ga4, collector);
    const adsData = await getData(event, data, rule, ads, collector);
    // Without any data mapping, GTM pushes the event, less the rule's remove
    const gtmData =
      !set && gtm?.data === undefined
        ? withoutRemoved(event, rule)
        : await getData(event, data, rule, gtm, collector);

    // A silent rule sends none of the default calls below.
    const send = !rule.silent;

    // Only a rule with an Ads label converts, never one by its name alone.
    const label = send && ads?.conversionId && eventMapping.ads?.label;
    if (send && ads?.conversionId && !label && rule.name)
      logger.debug(
        'Google Ads sends no conversion: the rule has a name but no ads.label',
      );

    // Resolve enhanced conversions user data if configured
    let adsUserData: Record<string, unknown> | undefined;
    if (label && ads?.enhancedConversions) {
      adsUserData = await resolveUserData(event, ads, collector);
    }

    await stepCall(
      () =>
        Promise.all([
          // Push to GA4 if configured
          ...(send && ga4?.measurementId
            ? [pushGA4Event(event, ga4, ga4Data, env, logger, report)]
            : []),
          // Push to Google Ads for a labelled rule
          ...(label && ads
            ? pushAdsEvent(event, ads, label, adsData, env, report, adsUserData)
            : []),
          // Push to GTM if configured
          ...(send && gtm?.containerId
            ? [pushGTMEvent(event, gtm, eventMapping.gtm, gtmData, env, logger)]
            : []),
        ]),
      'transport',
      'Google tag call failed',
    );
  },

  async on(type, context) {
    // Only handle consent events
    if (type !== 'consent' || !isObject(context.data)) return;

    // The consent groups this command changed, as booleans
    const consent: WalkerOS.Consent = {};
    Object.entries(context.data).forEach(([group, granted]) => {
      if (typeof granted === 'boolean') consent[group] = granted;
    });
    // `on` runs with the runtime (non-generic) context, so config.settings and
    // env surface as the loose base types. Narrowing them to this destination's
    // own Settings/Env needs a core-types change to make `on` generic over
    // Types; tracked as a follow-up. The two `as` casts mark that boundary.
    const settings = (context.config?.settings || {}) as Partial<Settings>;

    // Skip if consent mode is disabled (como === false)
    const mapping = resolveConsentMapping(settings);
    if (!mapping) return;

    // gtag is available after init() - on() is only called after init completes
    const env = context.env as Env;
    const { window } = getEnv<Env>(env);
    const gtag = window.gtag;
    if (!gtag) return;
    const gtags = [gtag, renamedLayer(settings, env)];

    // Safety net for setups that fire consent without init having seen a signal:
    // establish the denied default once before the first update.
    const defaultConsent = defaultConsentSet
      ? undefined
      : buildDefaultConsent(settings);

    // The command carries only the changed groups; a parameter is decided
    // from the whole consent state, granted only when every group mapped to
    // it is granted.
    const gtagConsent = resolveConsentMode(
      mapping,
      { ...context.collector.consent, ...consent },
      consent,
    );

    await stepCall(
      () =>
        Promise.all([
          ...(defaultConsent
            ? gtags.map((g) => g?.('consent', 'default', defaultConsent))
            : []),
          // Always use update after the initial default, when a parameter changes
          ...(Object.keys(gtagConsent).length
            ? gtags.map((g) => g?.('consent', 'update', gtagConsent))
            : []),
        ]),
      'consent-not-applied',
      'Google tag did not take the consent update',
    );
    defaultConsentSet = true;
  },
};

export default destinationGtag;
