import type { WalkerOS } from '@walkeros/core';
import {
  getMappingValue,
  isNumber,
  isObject,
  isString,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';
import { claimVendorAccount, getEnv, loadVendor } from '@walkeros/web-core';
import type { Destination, Lintrk, LintrkTrackData, Mapping } from './types';

// Types export
export * as DestinationLinkedIn from './types';

/**
 * LinkedIn Insight Tag web destination.
 *
 * Loads the LinkedIn Insight Tag script from LinkedIn's CDN and forwards
 * explicit conversions via `window.lintrk('track', ...)`. Opt-in: events
 * without `mapping.settings.conversion` produce zero calls.
 */

const LINKEDIN_SCRIPT_SRC =
  'https://snap.licdn.com/li.lms-analytics/insight.min.js';

/**
 * Install the LinkedIn `window.lintrk` queue shim. Mirrors the official
 * snippet: any call made before the CDN script loads is pushed to a queue
 * the script processes once it initializes.
 *
 * Idempotent - if `lintrk` is already installed (e.g. another tag installed
 * it), leave the existing function alone.
 */
function installLintrkQueue(env?: DestinationWeb.Env): void {
  const { window } = getEnv(env);
  if (window.lintrk) return;
  const lintrk: Lintrk = Object.assign(
    (...args: unknown[]) => {
      (lintrk.q ||= []).push(args);
    },
    { q: [] },
  );
  window.lintrk = lintrk;
}

function setPartnerGlobals(
  env: DestinationWeb.Env | undefined,
  partnerId: string,
): void {
  const { window } = getEnv(env);
  window._linkedin_partner_id = partnerId;
  const ids = (window._linkedin_data_partner_ids ||= []);
  if (!ids.includes(partnerId)) ids.push(partnerId);
}

/**
 * The Insight Tag script `loadVendor` injects with `loadScript`. lintrk
 * replays its own queue, so it is called synchronously and only a failed
 * script is reported.
 */
function vendor(
  config: { loadScript?: boolean; timeout?: number },
  env?: DestinationWeb.Env,
) {
  return loadVendor(
    config.loadScript ? LINKEDIN_SCRIPT_SRC : undefined,
    () => getEnv(env).window.lintrk,
    { timeout: config.timeout, document: getEnv(env).document },
  );
}

/** A resolved value that sets nothing. */
const unset = (value: unknown): value is undefined | null | '' =>
  value === undefined || value === null || value === '';

/**
 * Resolve the short-key walkerOS mapping shape into lintrk's track data,
 * every value as mapped.
 *
 * Input (already resolved via getMappingValue):
 *   { id, value?, currency?, eventId? }
 *
 * Output (vendor API shape):
 *   { conversion_id, conversion_value?, conversion_currency?, event_id }
 *
 * No `id`: no data. `event_id` defaults to the walkerOS event id. `crossed`
 * names the short keys whose value is not LinkedIn's documented type.
 */
function buildLintrkData(
  resolved: WalkerOS.Property | undefined,
  eventId: string,
): { data?: LintrkTrackData; crossed: string[] } {
  if (!isObject(resolved) || unset(resolved.id)) return { crossed: [] };

  const { id, value, currency } = resolved;
  const event = unset(resolved.eventId) ? eventId : resolved.eventId;
  const data: LintrkTrackData = { conversion_id: id, event_id: event };
  if (!unset(value)) data.conversion_value = value;
  if (!unset(currency)) data.conversion_currency = currency;

  const crossed = [
    !isNumber(id) && 'id',
    !unset(value) && !isNumber(value) && 'value',
    !unset(currency) && !isString(currency) && 'currency',
    !isString(event) && 'eventId',
  ].filter(isString);
  return { data, crossed };
}

export const destinationLinkedIn: Destination = {
  type: 'linkedin',

  config: {},

  init({ config, env }) {
    const settings = config.settings;
    if (!settings?.apiKey)
      throw new StepError('LinkedIn needs settings.apiKey', { code: 'config' });

    // The page runs one partner id: every lintrk request carries all of them
    claimVendorAccount('linkedin', settings.apiKey, getEnv(env).document);

    setPartnerGlobals(env, settings.apiKey);
    installLintrkQueue(env);

    // Script injection is opt-in via config.loadScript and happens at the
    // first push, so a page view can name the page load's event id first.
    // Users who already embed the Insight Tag snippet in their HTML leave
    // loadScript false - the destination only installs the queue shim and
    // mutates _linkedin_partner_id.
    return config;
  },

  async push(event, { config, rule, env, collector, logger, id }) {
    // The Insight Tag reads the page load's event id when it loads: the
    // event id of a page view, for deduplication with the Conversions API.
    const { window } = getEnv(env);
    if (
      config.loadScript &&
      event.name === 'page view' &&
      window._linkedin_event_id === undefined
    )
      window._linkedin_event_id = event.id;
    vendor(config, env).check();

    const { lintrk } = window;
    if (!lintrk)
      throw new StepError('LinkedIn Insight Tag not ready: lintrk is missing', {
        code: 'vendor-not-ready',
      });

    const mappingSettings: Mapping = rule?.settings || {};

    // Opt-in: a rule without a conversion makes no call. Honor rule-level
    // silent (core flag at packages/core/src/types/mapping.ts) the same way.
    if (rule?.silent !== true && mappingSettings.conversion !== undefined) {
      const resolved = await getMappingValue(
        event,
        mappingSettings.conversion,
        { collector },
      );

      const { data, crossed } = buildLintrkData(resolved, event.id);
      if (!data)
        throw new StepError(
          'LinkedIn conversion mapping resolved to no conversion id',
          { code: 'missing-input' },
        );
      if (crossed.length)
        reportCause(
          collector,
          logger,
          { step: stepId('destination', id), code: 'mapping' },
          'LinkedIn sends mapped conversion values past its documented types',
          { event: event.name, mappingKey: crossed.join(', ') },
          'warn',
        );

      await stepCall(
        () => lintrk('track', data),
        'transport',
        'LinkedIn lintrk call failed',
      );
    }
  },
};

export default destinationLinkedIn;
