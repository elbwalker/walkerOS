import type { Elb, Logger } from '@walkeros/core';
import { isObject } from '@walkeros/core';
import type {
  Settings,
  UsercentricsEventDetail,
  UsercentricsV3Api,
  UsercentricsV3CategoryState,
  UsercentricsV3ConsentDetails,
} from '../types';
import { parseConsent } from './parseConsent';

export interface V3AdapterContext {
  window: Window & typeof globalThis;
  elb: Elb.Fn;
  settings: Settings;
  logger: Logger.Instance;
}

/**
 * Map a V3 CategoryData.state value to a walkerOS boolean using strict
 * semantics: only fully-accepted categories are `true`. Any partial or
 * denied state (including future/unknown states) resolves to `false`.
 *
 * This matches the consent rule of thumb: any deny signal denies.
 */
function categoryStateToBoolean(state: UsercentricsV3CategoryState): boolean {
  return state === 'ALL_ACCEPTED';
}

/**
 * Build a synthetic UsercentricsEventDetail from V3 ConsentDetails.
 * Translates V3's structured consent state into the shape parseConsent expects.
 */
function buildDetailFromV3(
  details: UsercentricsV3ConsentDetails,
): UsercentricsEventDetail {
  const ucCategory: Record<string, boolean> = {};
  Object.entries(details.categories).forEach(([slug, category]) => {
    ucCategory[slug] = categoryStateToBoolean(category.state);
  });

  return {
    event: 'consent_status',
    type: details.consent.type === 'EXPLICIT' ? 'explicit' : 'implicit',
    ucCategory,
  };
}

/**
 * Whether a value has the ConsentDetails shape the adapter reads: a consent
 * object with a type and a categories object.
 */
function isConsentDetails(
  value: unknown,
): value is UsercentricsV3ConsentDetails {
  return (
    isObject(value) &&
    isObject(value.consent) &&
    typeof value.consent.type === 'string' &&
    isObject(value.categories)
  );
}

/**
 * Set up the V3 adapter. Consent comes from `UC_CONSENT`, which the CMP sends
 * whenever it applies a consent state (at its init and after every decision)
 * with the committed state as its detail. A setup read, not awaited, covers a
 * CMP that initialized before the source loaded, so the flow start never
 * waits on the CMP.
 *
 * The setup read goes through `window.__ucCmp` at call time. Usercentrics first
 * sets a pre-init placeholder there and replaces it once the SDK loads; a call
 * made on the old placeholder after that swap never settles.
 *
 * Returns a cleanup function that removes the event listener.
 */
export function setupV3Adapter(ctx: V3AdapterContext): () => void {
  const { window: win, elb, settings, logger } = ctx;
  // The setup read and the CMP's init UC_CONSENT can report the same state.
  let lastPublished: string | undefined;

  const publishFromDetails = (details: unknown): void => {
    if (!isConsentDetails(details)) {
      logger.error('consent read failed', { reason: 'no consent details' });
      return;
    }
    const detail = buildDetailFromV3(details);
    logger.debug('event received', detail);

    if (settings.explicitOnly && detail.type !== 'explicit') return;

    const state = parseConsent(detail, settings);
    if (Object.keys(state).length === 0) return;
    const key = JSON.stringify(
      Object.entries(state).sort(([a], [b]) => a.localeCompare(b)),
    );
    if (key === lastPublished) return;
    lastPublished = key;
    elb('walker consent', state);
  };

  const onConsent = (
    event: CustomEvent<UsercentricsV3ConsentDetails>,
  ): void => {
    publishFromDetails(event.detail);
  };
  win.addEventListener('UC_CONSENT', onConsent);

  const readWhenReady = async (): Promise<void> => {
    const placeholderOrCmp = win.__ucCmp;
    if (!placeholderOrCmp || !(await placeholderOrCmp.isInitialized())) return;
    const cmp = win.__ucCmp;
    if (cmp) publishFromDetails(await cmp.getConsentDetails());
  };
  readWhenReady().catch((error: unknown) => {
    logger.error('consent read failed', { error });
  });

  return () => {
    win.removeEventListener('UC_CONSENT', onConsent);
  };
}
