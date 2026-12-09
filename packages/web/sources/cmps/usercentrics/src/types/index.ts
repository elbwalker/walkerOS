import type { Source, Elb } from '@walkeros/core';

declare module '@walkeros/core' {
  interface SourceMap {
    usercentrics: { type: 'usercentrics'; platform?: 'web' };
  }
}

/**
 * Usercentrics consent detail structure.
 *
 * Built by the V2 and V3 adapters from the CMP's API and passed to the
 * consent parser. Carries category-level consent (ucCategory).
 */
export interface UsercentricsEventDetail {
  /** Always 'consent_status' for consent events */
  event: string;
  /** 'explicit' when user actively chose, 'implicit' for page-load defaults (casing may vary) */
  type: string;
  /** Action taken: 'onAcceptAllServices', 'onDenyAllServices', 'onUpdateServices' */
  action?: string;
  /** Category-level consent booleans (e.g. { marketing: true, functional: false }) */
  ucCategory?: Record<string, boolean>;
}

declare global {
  interface WindowEventMap {
    UC_UI_INITIALIZED: Event;
    UC_UI_CMP_EVENT: CustomEvent<UsercentricsV3CmpEventDetail>;
    UC_CONSENT: CustomEvent<UsercentricsV3ConsentDetails>;
  }
}

/** Usercentrics CONSENT_TYPE values (history entry type / V3 consent type). */
export type UsercentricsConsentType = 'explicit' | 'implicit';

/** A single entry in a V2 service's consent history (getServicesBaseInfo). */
export interface UsercentricsV2ConsentHistoryEntry {
  type: UsercentricsConsentType;
  status: boolean;
  /** CONSENT_ACTION, e.g. 'onAcceptAllServices' | 'onInitialPageLoad'. Not read for the gate. */
  action?: string;
  timestamp?: number;
}

/**
 * Usercentrics V2 service info shape returned by `UC_UI.getServicesBaseInfo()`.
 * Only the fields we use are typed - minimal surface, not a full V2 API mirror.
 */
export interface UsercentricsV2Service {
  /** Category slug: 'essential' | 'functional' | 'marketing' | custom */
  categorySlug: string;
  /** Service display name */
  name?: string;
  /** Consent state for this service */
  consent: {
    status: boolean;
    /** Consent decision history; an 'explicit' entry proves a real user decision. */
    history?: UsercentricsV2ConsentHistoryEntry[];
  };
}

/**
 * Usercentrics V2 window API (`window.UC_UI`).
 *
 * Methods are synchronous (unlike V3). All methods are optional because
 * Usercentrics does not guarantee every deployment exposes every method.
 */
export interface UsercentricsV2Api {
  /** On a V3 page the script's compatibility object answers with Promises. */
  isInitialized?: () => boolean | Promise<boolean>;
  getServicesBaseInfo?: () =>
    | UsercentricsV2Service[]
    | Promise<UsercentricsV2Service[]>;
  getServicesFullInfo?: () => Promise<UsercentricsV2Service[]>;
  areAllConsentsAccepted?: () => boolean;
}

/**
 * Usercentrics V3 category state. The SDK may add future states; we handle
 * unknowns conservatively as non-accepting.
 */
export type UsercentricsV3CategoryState =
  | 'ALL_ACCEPTED'
  | 'ALL_DENIED'
  | 'SOME_ACCEPTED'
  | 'NO_STATE'
  | string;

/**
 * Minimal V3 CategoryData - only fields the adapter reads.
 */
export interface UsercentricsV3CategoryData {
  state: UsercentricsV3CategoryState;
  name: string;
}

/**
 * Minimal V3 ConsentData - only the `type` field is used to distinguish
 * explicit vs implicit consent. Other fields (status, version, etc.) exist on
 * the real SDK but are not read by this adapter.
 */
export interface UsercentricsV3ConsentData {
  type: 'EXPLICIT' | 'IMPLICIT' | string;
}

/**
 * Minimal V3 ConsentDetails - only the fields the adapter reads.
 * The real SDK also exposes `services`; the source publishes categories only.
 */
export interface UsercentricsV3ConsentDetails {
  consent: UsercentricsV3ConsentData;
  categories: Record<string, UsercentricsV3CategoryData>;
}

/**
 * Usercentrics V3 window API (`window.__ucCmp`).
 *
 * Only the methods this adapter calls are typed - the real SDK surface is
 * much wider but we intentionally keep this narrow.
 */
export interface UsercentricsV3Api {
  isInitialized: () => Promise<boolean>;
  /** Resolves with nothing while the CMP holds no consent object yet. */
  getConsentDetails: () => Promise<UsercentricsV3ConsentDetails | undefined>;
}

/**
 * Detail of `UC_UI_CMP_EVENT`, the CMP's UI-interaction event the V2 adapter
 * reads decisions from.
 */
export interface UsercentricsV3CmpEventDetail {
  source?:
    | 'none'
    | 'button'
    | 'first'
    | 'second'
    | 'embeddings'
    | '__ucCmp'
    | string;
  type?: string;
  abTestVariant?: string;
}

declare global {
  interface Window {
    /**
     * Usercentrics V2 CMP API. Attached once the V2 Browser SDK is
     * initialized. Optional because the SDK loads asynchronously - guard
     * with a truthiness check before access.
     */
    UC_UI?: UsercentricsV2Api;
    /**
     * Usercentrics V3 CMP API. Attached once the V3 Browser SDK is
     * initialized. Optional because the SDK loads asynchronously - guard
     * with a truthiness check before access.
     */
    __ucCmp?: UsercentricsV3Api;
  }
}

/**
 * Settings for Usercentrics source
 */
export interface Settings {
  /**
   * Map Usercentrics categories to walkerOS consent groups.
   * Keys: Usercentrics category names (from ucCategory)
   * Values: walkerOS consent group names
   *
   * When multiple source categories map to the same group, strict AND logic
   * applies: ALL contributing source categories must be true for the target
   * group to be true. Any single false denies consent.
   *
   * Default: {} (pass through category names as-is)
   */
  categoryMap?: Record<string, string>;

  /**
   * Only publish when the user has actively decided. V3: consent.type ===
   * EXPLICIT. V2: an EXPLICIT entry exists in service consent history.
   * Implicit/default page-load states are suppressed. Set false to publish any
   * consent snapshot including implicit. Default: true.
   */
  explicitOnly?: boolean;

  /**
   * Which Usercentrics API to target.
   * - 'auto' (default): detect at init. If `window.__ucCmp` is present, use V3.
   *   If only `window.UC_UI` is present, use V2. If neither is present yet,
   *   register listeners for both so late-loading CMPs are still caught.
   * - 'v2': force legacy `window.UC_UI` path.
   * - 'v3': force current `window.__ucCmp` path.
   */
  apiVersion?: 'auto' | 'v2' | 'v3';
}

/**
 * User input settings (all optional)
 */
export type InitSettings = Partial<Settings>;

/**
 * No mapping configuration for this source
 */
export interface Mapping {}

/**
 * Push function type - uses elb for consent commands
 */
export type Push = Elb.Fn;

/**
 * Environment interface for Usercentrics source
 */
export interface Env extends Source.BaseEnv {
  window?: Window & typeof globalThis;
}

/**
 * Types bundle for Usercentrics source
 */
export type Types = Source.Types<Settings, Mapping, Push, Env, InitSettings>;

/**
 * Config type alias
 */
export type Config = Source.Config<Types>;
