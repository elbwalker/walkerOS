import { mockScriptDocument } from '@walkeros/web-core/dev';
import type { Env } from '../types';

/** A page where OpenAI's pixel runs and sends nothing. */
export const push: Env = {
  window: { oaiq: () => {} },
  document: mockScriptDocument(),
};

/** The calls a simulation records. */
export const simulation = ['call:window.oaiq'];
