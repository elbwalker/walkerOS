import type { WalkerOS } from '@walkeros/core';
import type { AdsSettings, ReportParam } from '../types';
import type { DestinationWeb } from '@walkeros/web-core';
import { isObject } from '@walkeros/core';
import { getEnv } from '@walkeros/web-core';

/**
 * Sends the conversion for `label` as configured: `transaction_id` is the
 * event id unless mapped, `currency` only as set or mapped. A value without
 * currency and a phone number without its leading + each get one WARN.
 */
export function pushAdsEvent(
  event: WalkerOS.Event,
  settings: AdsSettings,
  label: string,
  data: unknown,
  env: DestinationWeb.Env | undefined,
  report: ReportParam,
  userData?: Record<string, unknown>,
): unknown[] {
  const { conversionId, currency } = settings;

  const params: Gtag.CustomParams = {
    send_to: `${conversionId}/${label}`,
    transaction_id: event.id,
    ...(currency ? { currency } : {}),
    ...(isObject(data) ? data : {}),
  };

  if (params.value !== undefined && params.currency === undefined)
    report(
      'Google Ads conversion has a value but no currency',
      { mappingKey: 'currency' },
      'warn',
    );
  const phone = userData?.phone_number;
  if (
    phone !== undefined &&
    !(typeof phone === 'string' && phone.startsWith('+'))
  )
    report(
      'Enhanced conversions phone_number is not E.164 (no leading +)',
      { mappingKey: 'phone_number' },
      'warn',
    );

  const { window } = getEnv(env);
  const gtag = window.gtag as Gtag.Gtag;

  // user_data is page-wide, so it is set before every enhanced conversion
  const calls: unknown[] = [];
  if (userData) calls.push(gtag('set', 'user_data', userData));

  calls.push(gtag('event', 'conversion', params));
  return calls;
}
