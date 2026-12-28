import type {
  Mapping as WalkerOSMapping,
  WalkerOS,
  Destination as CoreDestination,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';

declare global {
  interface Window {
    UET?: UET;
    /** The page's own queue or tag. */
    uetq?: unknown;
  }
}

export type AdStorage = 'granted' | 'denied';

/** The part of Microsoft's tag the destination uses. */
export interface Tag {
  push(command: 'event', name: string, data: WalkerOS.AnyObject): void;
  push(
    command: 'consent',
    action: 'update',
    state: { ad_storage: AdStorage },
  ): void;
  /** False until the tag sends, undocumented. Absent counts as started. */
  uetLoaded?: boolean;
}

export interface TagOptions {
  ti: string;
  disableAutoPageView: boolean;
  /** False: the tag takes no consent from Google's consent mode or a TCF string. */
  enableAutoConsent?: boolean;
  q: unknown[];
}

export type UET = new (options: TagOptions) => Tag;

export interface Settings {
  tagId: string;
}

export type InitSettings = Partial<Settings>;

/** No settings of its own: every Microsoft field is plain `data`. */
export interface Mapping {}

export interface Env extends DestinationWeb.Env {
  window: {
    // Optional: absent until Microsoft's script has loaded.
    UET?: UET;
    /** The page's own queue or tag, only read. */
    uetq?: unknown;
    location?: { href: string };
  };
}

export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export type Destination = DestinationWeb.Destination<Types>;
export type Config = DestinationWeb.Config<Types>;
export type Context = CoreDestination.PushContext<Types>;

export type Rule = WalkerOSMapping.Rule<Mapping>;
export type Rules = WalkerOSMapping.Rules<Rule>;
