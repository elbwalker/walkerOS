import type { WalkerOS } from '@walkeros/core';
import type { AdsSettings, ReportParam } from '../types';
import type { DestinationWeb } from '@walkeros/web-core';
import { isObject } from '@walkeros/core';
import { getEnv } from '@walkeros/web-core';

/**
 * Sends the conversion for `label` as configured: `transaction_id` is the
 * event id unless mapped, `currency` only as set or mapped. A value without
 * currency, a phone number without its leading + and a Merchant Center ID
 * without `purchase` each get one WARN.
 */
export function pushAdsEvent(
  event: WalkerOS.Event,
  settings: AdsSettings,
  label: string,
  data: unknown,
  env: DestinationWeb.Env | undefined,
  report: ReportParam,
  userData?: Record<string, unknown>,
  purchase?: boolean,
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
  if (params.aw_merchant_id !== undefined && !purchase)
    report(
      'Google Ads drops the cart data: the rule has no ads.purchase',
      { mappingKey: 'aw_merchant_id' },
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

  // user_data is page-wide and Google merges a set into the last one, where
  // `{}` clears nothing: only null takes the previous buyer's data away
  const calls: unknown[] = [];
  if (userData) calls.push(gtag('set', { user_data: null }));
  if (userData && Object.keys(userData).length)
    calls.push(gtag('set', 'user_data', userData));

  calls.push(gtag('event', purchase ? 'purchase' : 'conversion', params));
  return calls;
}
