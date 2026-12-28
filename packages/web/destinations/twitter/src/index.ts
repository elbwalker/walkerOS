import type { WalkerOS } from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';
import type {
  Automatic,
  Config,
  Context,
  Destination,
  Env,
  Twq,
} from './types';
import { StepError, stepCall } from '@walkeros/core';
import { getEnv, loadVendor } from '@walkeros/web-core';
import { buildEvent } from './event';

export * as DestinationTwitter from './types';

const SCRIPT_SRC = 'https://static.ads-twitter.com/uwt.js';

/**
 * Off before the pixel starts: they send clicks, form fields and the shop
 * events of window.dataLayer without a mapping, and go on after a withdrawal,
 * because the pixel has no consent call.
 */
const AUTOMATIC: Automatic[] = [
  'autoConfig',
  'autoAdvancedMatching',
  'dataLayerTracking',
  'autoDwellTracking',
];

/** The address of the last page view of each pixel of a page, by any step. */
const views = new WeakMap<object, Record<string, string | undefined>>();

/** The queue of X's snippet: its script replays the calls and serves later ones. */
function setup(env?: Env): void {
  const { window } = getEnv<Env>(env);
  if (window.twq) return;
  const queue: unknown[] = [];
  const twq: Twq = Object.assign(
    (...call: unknown[]) =>
      void (twq.exe ? twq.exe(...call) : queue.push(call)),
    { queue },
  );
  window.twq = twq;
}

function vendor(config: Config, env?: Env) {
  const { window, document } = getEnv<Env>(env);
  return loadVendor(
    config.loadScript ? SCRIPT_SRC : undefined,
    () => window.twq,
    { timeout: config.timeout, document },
  );
}

function pixel(env?: DestinationWeb.Env): Twq {
  const { twq, twttr } = getEnv(env).window;
  if (!twq)
    throw new StepError('X Pixel not ready: window.twq is missing', {
      code: 'vendor-not-ready',
    });
  // X's script looks for window.twq once, when it runs for the first time
  if (twttr?.conversion && !twq.exe)
    throw new StepError(
      "X Pixel not ready: X's script ran before window.twq existed and never reads it. Remove the older X tag (oct.js)",
      { code: 'vendor-not-ready' },
    );
  return twq;
}

/** `config` is X's page view, and its only one. False when X has it already. */
async function countView(
  twq: Twq,
  window: object,
  pixelId: string,
  url?: string,
): Promise<boolean> {
  const last = views.get(window) ?? {};
  if (pixelId in last && last[pixelId] === url) return false;
  views.set(window, { ...last, [pixelId]: url });
  await twq('config', pixelId);
  return true;
}

async function send(event: WalkerOS.Event, context: Context): Promise<void> {
  const { config, rule, env, logger } = context;
  const { pixelId = '' } = config.settings ?? {};
  const isView = event.name === 'page view';
  // X takes no event name: a conversion is what a rule gives an Event ID
  if (!rule && !isView) {
    logger.debug('X Pixel skipped an event no rule maps', {
      event: event.name,
    });
    return;
  }
  vendor(config, env).check();
  const twq = pixel(env);

  if (isView) {
    const { window } = getEnv<Env>(env);
    // X's script reads the address at the call, not the one a held event has
    const url = window.location?.href ?? event.source?.url;
    const counted = await stepCall(
      () => countView(twq, window, pixelId, url),
      'transport',
      'X Pixel call failed',
    );
    if (!counted)
      logger.debug('X Pixel has the page view of this address already', {
        event: event.name,
      });
    if (!rule?.settings && !rule?.data) return;
  }

  const [eventId, parameters] = await buildEvent(event, context);
  await stepCall(
    () => twq('event', eventId, parameters),
    'transport',
    'X Pixel call failed',
  );
}

export const destinationTwitter: Destination = {
  type: 'twitter',

  config: {},

  async init({ config, env }) {
    const { pixelId } = config.settings ?? {};
    if (!pixelId)
      throw new StepError('X Pixel needs settings.pixelId', { code: 'config' });
    // Only with our script: X's snippet stops when window.twq exists
    if (config.loadScript) setup(env);
    const twq = pixel(env);
    vendor(config, env);
    const { window } = getEnv<Env>(env);
    await stepCall(
      async () => {
        for (const feature of AUTOMATIC)
          await twq('set', feature, 'false', pixelId);
        await countView(twq, window, pixelId, window.location?.href);
      },
      'vendor-not-ready',
      'X Pixel init failed',
    );
  },

  async push(event, context) {
    if (!context.rule?.silent) await send(event, context);
  },
};

export default destinationTwitter;
