import type {
  Mapping as WalkerOSMapping,
  Destination as CoreDestination,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';

declare global {
  interface Window {
    _fbq?: facebook.Pixel.Event;
    fbq?: facebook.Pixel.Event;
  }

  namespace facebook.Pixel {
    interface Event {
      (
        command: 'set',
        key: 'autoConfig',
        value: boolean,
        pixelId: string,
      ): void;
      (
        command: 'dataProcessingOptions',
        options: Array<'LDU'>,
        country?: number,
        state?: number,
      ): void;
    }
  }
}

/** Meta's Limited Data Use, sent before the pixel's init. */
export interface DataProcessingOptions {
  options: Array<'LDU'>;
  country?: number;
  state?: number;
}

export interface Settings {
  pixelId: string;
  autoConfig?: boolean;
  dataProcessingOptions?: DataProcessingOptions;
  /**
   * Runtime state, not user-facing: the last consent call the destination
   * made to the pixel.
   */
  _state?: { consent?: 'grant' | 'revoke' };
}

export type InitSettings = Partial<Settings>;

export interface Mapping {
  track?: StandardEventNames;
  trackCustom?: string;
}

export interface Env extends DestinationWeb.Env {
  window: {
    // Optional: the SDK global is absent until `setup` installs the stub.
    fbq?: facebook.Pixel.Event;
    _fbq?: facebook.Pixel.Event;
  };
}

export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export type Destination = DestinationWeb.Destination<Types>;
export type Config = DestinationWeb.Config<Types>;

export type Rule = WalkerOSMapping.Rule<Mapping>;
export type Rules = WalkerOSMapping.Rules<Rule>;

export type StandardEventNames =
  | 'PageView'
  | 'AddPaymentInfo'
  | 'AddToCart'
  | 'AddToWishlist'
  | 'CompleteRegistration'
  | 'Contact'
  | 'CustomizeProduct'
  | 'Donate'
  | 'FindLocation'
  | 'InitiateCheckout'
  | 'Lead'
  | 'Purchase'
  | 'Schedule'
  | 'Search'
  | 'StartTrial'
  | 'SubmitApplication'
  | 'Subscribe'
  | 'ViewContent'
  | string;
