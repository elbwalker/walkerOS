import { mockScriptDocument } from '@walkeros/web-core/dev';
import type { Env, TTQ } from '../types';

const noop = () => {};

/** Build a fresh mock ttq: each call returns a new object so tests can mutate independently. */
function makeMockTTQ(): TTQ {
  return Object.assign(() => {}, {
    load: noop,
    page: noop,
    instance: () => ({ track: noop, page: noop, identify: noop }),
    holdConsent: noop,
    revokeConsent: noop,
    grantConsent: noop,
    methods: [
      'page',
      'track',
      'identify',
      'instances',
      'debug',
      'on',
      'off',
      'once',
      'ready',
      'alias',
      'group',
      'enableCookie',
      'disableCookie',
      'holdConsent',
      'revokeConsent',
      'grantConsent',
    ],
    _i: {},
    loaded: true,
  });
}

/** Minimal web env: window has a mock ttq, document takes the Pixel script. */
function makeEnv(): Env {
  return {
    window: {
      ttq: makeMockTTQ(),
    },
    document: mockScriptDocument(),
  };
}

/**
 * Pre-init env — destination init() call will set up ttq and load the
 * script. Tests receive this as a starting point.
 */
export const init: Env = makeEnv();

/**
 * Post-init env — same shape; the test runner clones this and replaces
 * individual ttq methods with jest.fn() so it can assert on calls.
 */
export const push: Env = makeEnv();

/** Simulation tracking paths for CLI --simulate. */
export const simulation = [
  'call:window.ttq.load',
  'call:window.ttq.instance',
  'call:window.ttq.instance.track',
  'call:window.ttq.instance.page',
  'call:window.ttq.instance.identify',
  'call:window.ttq.page',
  'call:window.ttq.holdConsent',
  'call:window.ttq.revokeConsent',
  'call:window.ttq.grantConsent',
];
