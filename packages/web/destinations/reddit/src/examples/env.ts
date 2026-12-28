import { mockScriptDocument } from '@walkeros/web-core/dev';
import type { Env } from '../types';

/** A page where Reddit's pixel runs and sends nothing. */
export const push: Env = {
  window: { rdt: () => {} },
  document: mockScriptDocument(),
};

/** The calls a simulation records. */
export const simulation = ['call:window.rdt'];
