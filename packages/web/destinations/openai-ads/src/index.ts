import type { WalkerOS } from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';
import type {
  Config,
  Context,
  Destination,
  Env,
  Oaiq,
  UserData,
} from './types';
import type { Report } from './values';
import {
  getGrantedConsent,
  isObject,
  isString,
  mappedData,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import { getEnv, loadVendor } from '@walkeros/web-core';
import { buildEvent, EVENT_KEYS } from './event';
import { rules } from './rules';
import { buildUser, nextUser, USER_KEYS } from './user';

export * as DestinationOpenAIAds from './types';

const SCRIPT_SRC = 'https://bzrcdn.openai.com/sdk/oaiq.min.js';

/** What each pixel of a page was told about the visitor, by any step. */
const users = new WeakMap<object, Record<string, UserData>>();

/** The queue of OpenAI's snippet: its script replays the calls once it has loaded. */
function setup(env?: Env): void {
  const { window } = getEnv<Env>(env);
  if (window.oaiq) return;
  const q: unknown[] = [];
  window.oaiq = Object.assign((...call: unknown[]) => void q.push(call), { q });
}

function vendor(config: Config, env?: Env) {
  const { window, document } = getEnv<Env>(env);
  return loadVendor(
    config.loadScript ? SCRIPT_SRC : undefined,
    () => window.oaiq,
    { timeout: config.timeout, document },
  );
}

function pixel(env?: DestinationWeb.Env): Oaiq {
  const { oaiq } = getEnv(env).window;
  if (!oaiq)
    throw new StepError('OpenAI Ads pixel not ready: window.oaiq is missing', {
      code: 'vendor-not-ready',
    });
  return oaiq;
}

/** Whether the pixel was told a no: then it drops every event without an answer. */
function isWithdrawn({ config, collector }: Context): boolean {
  const { consent = {} } = config;
  return (
    Object.keys(consent).some((key) => key in collector.consent) &&
    getGrantedConsent(consent, collector.consent) === false
  );
}

const list = (keys: string[]) => [...new Set(keys)].join(', ');

function tell(
  { leftOut, refused, warned }: Report,
  event: WalkerOS.Event,
  context: Context,
): void {
  const { collector, logger, id } = context;
  const step = stepId('destination', id);
  // One line per push: the cause log keeps one line per step and code
  const lost = [
    // Such as an event that carries a consent of its own
    isWithdrawn(context) &&
      'OpenAI Ads was told a withdrawal and drops this event',
    refused.length &&
      `OpenAI Ads may drop this event for a value sent as mapped: ${list(refused)}`,
    leftOut.length && `OpenAI Ads left out ${list(leftOut)}`,
  ]
    .filter(isString)
    .join('; ');
  if (lost)
    reportCause(collector, logger, { step, code: 'not-sent' }, lost, {
      event: event.name,
    });
  if (warned.length)
    reportCause(
      collector,
      logger,
      { step, code: 'mapping' },
      `OpenAI Ads sent as mapped: ${list(warned)}`,
      { event: event.name },
      'warn',
    );
}

async function send(event: WalkerOS.Event, context: Context): Promise<void> {
  const { config, rule, env, logger } = context;
  // Also with a mapping of the user's own, which replaces the package's rules
  if (!rule) {
    logger.debug('OpenAI Ads skipped an event no rule maps', {
      event: event.name,
    });
    return;
  }
  vendor(config, env).check();

  const { pixelId = '', doNotHash } = config.settings ?? {};
  const mapped = mappedData(context, { object: true }).data ?? {};
  const report: Report = {
    leftOut: Object.keys(mapped)
      .filter((key) => ![...EVENT_KEYS, ...USER_KEYS].includes(key))
      .map((key) => `${key} (not a field of the pixel)`),
    refused: [],
    warned: [],
  };
  const measure = buildEvent(event, rule.name, mapped, report);
  const visitor = await buildUser(mapped, doNotHash, report);
  tell(report, event, context);

  const oaiq = pixel(env);
  const { window } = getEnv<Env>(env);
  const known = users.get(window) ?? {};
  const user = nextUser(known[pixelId], visitor);
  if (user) users.set(window, { ...known, [pixelId]: user });
  await stepCall(
    () =>
      Promise.all([
        user && oaiq('init', { pixelId, user }),
        // `measure` would also reach every other pixel on the page
        oaiq('measureSingle', pixelId, ...measure),
      ]),
    'transport',
    'OpenAI Ads pixel call failed',
  );
}

export const destinationOpenAIAds: Destination = {
  type: 'openai-ads',

  config: { mapping: rules },

  async init({ config, env }) {
    const { pixelId } = config.settings ?? {};
    if (!pixelId)
      throw new StepError('OpenAI Ads needs settings.pixelId', {
        code: 'config',
      });
    // Only with our script: the page's own snippet stops when a queue exists
    if (config.loadScript) setup(env);
    vendor(config, env);
    const oaiq = pixel(env);
    await stepCall(
      () => oaiq('init', { pixelId }),
      'vendor-not-ready',
      'OpenAI Ads pixel init failed',
    );
  },

  async push(event, context) {
    if (!context.rule?.silent) await send(event, context);
  },

  async on(type, { config, data, env, collector }) {
    const required = config.consent;
    if (type !== 'consent' || !required || !isObject(data)) return;
    if (!Object.keys(required).some((key) => key in data)) return;

    // The grant is told as well: a denial from an earlier visit is stored
    await stepCall(
      () =>
        pixel(env)(
          'consent',
          getGrantedConsent(required, collector.consent) !== false,
        ),
      'consent-not-applied',
      'OpenAI Ads did not take the consent update',
    );
  },
};

export default destinationOpenAIAds;
