import { mockScriptDocument } from '@walkeros/web-core/dev';
import type { Env } from '../types';

/** A page where HubSpot's script runs and sends nothing. */
export const push: Env = {
  window: { _hsq: { push: () => {} }, _hsp: { push: () => {} } },
  document: mockScriptDocument(),
};

/** The calls a simulation records. */
export const simulation = ['call:window._hsq.push', 'call:window._hsp.push'];
