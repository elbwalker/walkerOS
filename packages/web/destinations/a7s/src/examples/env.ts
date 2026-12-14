import { mockScriptDocument } from '@walkeros/web-core/dev';
import type { Env } from '../types';

/**
 * Example environment configurations for A7s Analytics destination
 *
 * These environments provide standardized mock structures for testing
 * and development without requiring external dependencies.
 */

// Simple no-op function for mocking
const noop = () => {};

export const init: Env | undefined = {
  window: {
    // a7s absent: init() is expected to install the stub.
  },
  document: mockScriptDocument(),
};

export const push: Env = {
  window: {
    a7s: Object.assign(noop, {
      // Add queue property for analytics loading pattern
      q: [] as IArguments[],
    }),
  },
  document: mockScriptDocument(),
};

/**
 * Simulation tracking paths
 * Specifies which function calls to track during simulation
 */
export const simulation = [
  'call:window.a7s', // Track a7s function calls
];
