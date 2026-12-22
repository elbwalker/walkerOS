import type {
  Mapping as WalkerOSMapping,
  Destination as CoreDestination,
  WalkerOS,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';

/**
 * Some of TikTok's standard event names, for IDE autocomplete on
 * `mapping.name`. TikTok's own list is the complete one:
 * https://ads.tiktok.com/help/article/standard-events-parameters
 * `| string` allows any other name.
 */
export type StandardEventNames =
  | 'ViewContent'
  | 'Search'
  | 'AddToWishlist'
  | 'AddToCart'
  | 'InitiateCheckout'
  | 'AddPaymentInfo'
  | 'Purchase'
  | 'Contact'
  | 'Download'
  | 'SubmitForm'
  | 'CompleteRegistration'
  | 'Subscribe'
  | (string & {});

/**
 * Settings (destination-level).
 *
 * apiKey is the TikTok Pixel ID. `identify` resolves to Advanced Matching
 * parameters (email, phone_number, external_id); the destination passes them
 * to ttq.instance(apiKey).identify() unhashed, and TikTok states that its
 * Pixel hashes email and phone number. Event sections to flatten into
 * prefixed TikTok event parameters go in `config.include` (or a rule's
 * `include`), not here. All other TikTok-native options (e.g.,
 * `limited_data_use`, `historyObserver`) are passed through to
 * `ttq.load(apiKey, options)`.
 */
export interface Settings {
  /** TikTok Pixel ID, the first argument to ttq.load(...). Required. */
  apiKey: string;
  /**
   * walkerOS mapping value resolving to an Advanced Matching object with any
   * of: `email`, `phone_number`, `external_id`. Applied on first push and
   * re-fired only on change (runtime state in _state.lastIdentity).
   */
  identify?: WalkerOSMapping.Value;
  /** Restrict data use under U.S. state privacy laws. Forwarded to ttq.load(); when unset, the TikTok default applies. */
  limited_data_use?: boolean;
  /**
   * A consent revocation calls ttq.revokeConsent(), which also deletes the
   * person's earlier website data at TikTok, instead of ttq.holdConsent().
   */
  deleteOnRevoke?: boolean;
  /**
   * Runtime state, populated by init() and mutated by push(). Not
   * user-facing. Stores last-resolved identity so subsequent pushes with
   * unchanged values skip redundant identify() calls.
   */
  _state?: RuntimeState;
  /**
   * Pass-through bucket: any additional TikTok Pixel init config (snake_case
   * keys per TikTok's docs). Merged into ttq.load()'s second argument.
   */
  [key: string]: unknown;
}

export interface RuntimeState {
  /** The Advanced Matching values the Pixel holds: it merges each identify. */
  lastIdentity?: IdentifyParams;
}

export type InitSettings = Partial<Settings>;

/**
 * Mapping (rule.settings): per-event overrides.
 *
 * identify: mapping value resolving to an Advanced Matching object (same
 *           shape as settings.identify). Replaces the destination-level
 *           identity for this single push.
 */
export interface Mapping {
  identify?: WalkerOSMapping.Value;
}

/**
 * Advanced Matching parameter shape: what settings.identify resolves to,
 * sent as mapped (TikTok documents strings). If the resolved object has no
 * non-empty values, the destination skips the identify() call entirely.
 */
export interface IdentifyParams {
  email?: WalkerOS.Property;
  phone_number?: WalkerOS.Property;
  external_id?: WalkerOS.Property;
}

/**
 * Minimal surface of TikTok's window.ttq this destination uses: the queue of
 * TikTok's base code (or the one `setup()` installs), replaced by the Pixel
 * once its script runs. Tests attach a mock to env.window.ttq.
 */
export interface TTQ {
  load: (pixelId: string, config?: Record<string, unknown>) => void;
  page: () => void;
  instance: (pixelId: string) => TTQInstance;
  /** TikTok's consent mode; a base code has them only where the site added them. */
  holdConsent?: () => void;
  revokeConsent?: () => void;
  grantConsent?: () => void;
  /** Queue-based pattern: the snippet sets this; the destination does not read it. */
  methods?: string[];
  /** Internal queue populated before the CDN SDK loads. */
  _i?: Record<string, unknown>;
  /** When each pixel was loaded, by pixel ID (base code). */
  _t?: Record<string, number>;
  /** The options each pixel was loaded with, by pixel ID (base code). */
  _o?: Record<string, Record<string, unknown>>;
  /** Flag the snippet sets after the real SDK loads. */
  loaded?: boolean;
}

/** `ttq.instance(pixelId)`: its calls report to that one pixel. */
export interface TTQInstance {
  track: (
    event: string,
    params?: Record<string, unknown>,
    options?: { event_id?: string },
  ) => void;
  /** TikTok's Pageview, with optional event parameters. */
  page: (params?: Record<string, unknown>) => void;
  identify: (params: IdentifyParams) => void;
}

/**
 * Env: the destination reads `window.ttq` via getEnv(env). Tests attach
 * a mock ttq to env.window; production reads window.ttq created by the
 * SDK snippet.
 */
export interface Env extends DestinationWeb.Env {
  window: {
    ttq: TTQ;
  };
}

/**
 * TikTok's base-code queue, as `setup()` installs it until the Pixel script
 * replays it: an array of the calls made on `ttq`, each pixel's own calls in
 * `_i[pixelId]` (`_u` is the script `load` registered it with).
 */
export type TTQStub = unknown[] & {
  methods: string[];
  _i: Record<string, unknown[] & { _u?: string }>;
  _t: Record<string, number>;
  _o: Record<string, Record<string, unknown>>;
  load: (pixelId: string, options?: Record<string, unknown>) => void;
  instance: (pixelId: string) => Record<string, (...args: unknown[]) => void>;
};

declare global {
  interface Window {
    ttq?: TTQ | TTQStub;
    /** The name of TikTok's queue on window, set by its base code. */
    TiktokAnalyticsObject?: string;
  }
}

export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export type Destination = DestinationWeb.Destination<Types>;
export type Config = DestinationWeb.Config<Types>;

export interface TikTokDestination extends Destination {
  env?: Env;
}

export type Rule = WalkerOSMapping.Rule<Mapping>;
export type Rules = WalkerOSMapping.Rules<Rule>;
