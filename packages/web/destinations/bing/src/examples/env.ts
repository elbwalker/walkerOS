import { mockScriptDocument } from '@walkeros/web-core/dev';
import type { Env, Tag } from '../types';

/** A tag that runs at once and sends nothing. */
class UET implements Tag {
  push(..._args: unknown[]): void {}
}

export const push: Env = {
  window: { UET },
  document: mockScriptDocument(),
};

/** The calls a simulation records. */
export const simulation = ['call:window.UET.push'];
