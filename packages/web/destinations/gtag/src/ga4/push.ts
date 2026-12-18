import type { WalkerOS, Logger } from '@walkeros/core';
import type { GA4Settings, Parameters, Env, ReportParam } from '../types';
import { isObject, StepError } from '@walkeros/core';
import { normalizeEventName } from '@walkeros/transformer-ga4';
import { normalizeParamName } from '../shared/mapping';
import { getEnv } from '@walkeros/web-core';

/** GA4 logs at most 25 parameters per event. */
const GA4_MAX_PARAMS = 25;
/** GA4 logs an event name of at most 40 characters. */
const GA4_MAX_NAME_LENGTH = 40;
/** GA4's value lengths: 100 characters, these page parameters excepted. */
const GA4_VALUE_LIMITS: Record<string, number> = {
  page_title: 300,
  page_referrer: 420,
  page_location: 1000,
};
const GA4_MAX_VALUE_LENGTH = 100;

/**
 * Parameter names GA4 reserves on an event, mapped to the reason.
 *
 * Deliberately NOT Google's published reserved list. That list governs which
 * names may be registered as custom dimensions, not which may be sent, and it
 * contains `currency`, which is required on every ecommerce event.
 *
 * These two are also the complete set `include` can produce: every other
 * section key carries a `<section>_` prefix that lifts it out of GA4's
 * vocabulary. A guard test holds that claim to the reserved list over time.
 */
export const GA4_RESERVED_PARAMS = {
  // From event.source.platform, set on every walkerOS event. GA4 reads it into
  // collected_traffic_source.manual_source_platform, which declares a manual
  // campaign carrying no source or medium. That reports as Unassigned.
  source_platform: 'GA4 reads it as a manual traffic source',
  // From event.user.id. GA4 takes identity through gtag('config'|'set'); as an
  // event parameter the name is reserved and ignored, costing a param slot.
  user_id: 'reserved by GA4; set identity via gtag config',
} as const;

// Lookup by arbitrary string without widening the literal key types above,
// which the drift guard needs to compare against the event model.
const reservedReason = new Map<string, string>(
  Object.entries(GA4_RESERVED_PARAMS),
);

export function pushGA4Event(
  event: WalkerOS.Event,
  settings: GA4Settings,
  data: WalkerOS.AnyObject,
  env: Env | undefined,
  _logger: Logger.Instance,
  report: ReportParam,
): unknown {
  const { window } = getEnv<Env>(env);

  if (!settings.measurementId)
    throw new StepError('Config settings ga4.measurementId missing', {
      code: 'config',
    });

  // Coerce every param name into GA4's charset before it goes out. Reserved
  // matching runs on the normalized name, so an illegal spelling cannot
  // smuggle a reserved name through.
  const eventParams: Parameters = {};
  if (isObject(data)) {
    for (const [rawName, value] of Object.entries(data)) {
      const name = normalizeParamName(rawName);

      // A name GA4 cannot carry, or two names one param: the mapping is
      // wrong. The parameter is dropped and reported, the event still goes.
      if (!name) {
        report('GA4 param dropped: its name is empty', { mappingKey: rawName });
        continue;
      }

      // The one name left out: walkerOS's own `include` composes it from
      // source.platform, and GA4 would report every visit as Unassigned.
      if (name === 'source_platform') {
        report(
          `GA4 source_platform left out: ${GA4_RESERVED_PARAMS.source_platform}`,
          { mappingKey: rawName },
          'warn',
          'not-sent',
        );
        continue;
      }

      if (name in eventParams) {
        report(
          'GA4 param dropped: its name collides with an earlier one after normalization',
          { mappingKey: rawName },
        );
        continue;
      }

      eventParams[name] = value;
    }
  }

  // Event name (snake_case default)
  const eventName = normalizeEventName(
    event.name,
    settings.snakeCase !== false,
  );

  // GA4's limits: everything goes out as mapped, one WARN names each crossing.
  const crossed: string[] = [];
  if (eventName.length > GA4_MAX_NAME_LENGTH)
    crossed.push(`name (over ${GA4_MAX_NAME_LENGTH} characters)`);
  if (Object.keys(eventParams).length > GA4_MAX_PARAMS)
    crossed.push(`params (over ${GA4_MAX_PARAMS})`);
  for (const [name, value] of Object.entries(eventParams)) {
    const limit = GA4_VALUE_LIMITS[name] ?? GA4_MAX_VALUE_LENGTH;
    if (typeof value === 'string' && value.length > limit)
      crossed.push(`params.${name} (over ${limit} characters)`);
    if (reservedReason.has(name))
      crossed.push(`params.${name} (reserved by GA4)`);
  }
  if (crossed.length)
    report('GA4 limits crossed: ' + crossed.join(', '), {}, 'warn');

  // Set the GA4 stream id
  eventParams.send_to = settings.measurementId;

  // Debug mode
  if (settings.debug) eventParams.debug_mode = true;

  const gtag = window.gtag!;
  return gtag('event', eventName, eventParams);
}
