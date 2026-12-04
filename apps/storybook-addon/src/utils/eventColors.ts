import {
  eventAction,
  eventContext,
  eventEntity,
  eventGlobals,
  eventProperty,
} from '@walkeros/explorer/design';
import type { WalkerOSAddon } from '../types';

export type HighlightKind = keyof NonNullable<WalkerOSAddon['highlights']>;

// Event colours of the walkerOS design system, their dark values: every use
// pairs them with the dark visualisation ground vizBg.
export const highlightColors: Record<HighlightKind, string> = {
  globals: eventGlobals.dark,
  context: eventContext.dark,
  entity: eventEntity.dark,
  property: eventProperty.dark,
  action: eventAction.dark,
};
