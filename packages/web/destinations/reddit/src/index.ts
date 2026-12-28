import type { DestinationWeb } from '@walkeros/web-core';
import type {
  Config,
  Destination,
  Env,
  Rdt,
  ServerConfig,
  Settings,
} from './types';
import {
  getGrantedConsent,
  isObject,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import { getEnv, loadVendor } from '@walkeros/web-core';
import { buildEvent } from './event';

export * as DestinationReddit from './types';

/** What Reddit's script knows of us on a page, by any step: it has one state. */
interface Page {
  /** The pixels the steps of this page have started. */
  own: Set<string>;
  /** The visitor said no, so Reddit's cookies are off. */
  cookiesOff?: boolean;
}

const pages = new WeakMap<object, Page>();

function pageOf(window: object): Page {
  const page = pages.get(window) ?? { own: new Set() };
  pages.set(window, page);
  return page;
}

/** The queue of Reddit's snippet: its script replays the calls. */
function setup(window: Env['window']): void {
  if (window.rdt) return;
  const callQueue: unknown[][] = [];
  const rdt: Rdt = Object.assign(
    (...call: unknown[]) =>
      void (rdt.sendEvent ? rdt.sendEvent(...call) : callQueue.push(call)),
    { callQueue },
  );
  window.rdt = rdt;
}

/**
 * Reddit writes the account's settings here before its script starts. Only what
 * goes along about the page is kept: the others search the page for emails and
 * phone numbers, and send events nobody mapped, also after a no.
 */
function withoutAutomatic(rdt: Rdt): void {
  if (rdt.sendEvent || '_serverConfig' in rdt) return;
  let esc: ServerConfig['esc'];
  Object.defineProperty(rdt, '_serverConfig', {
    // The script asks Reddit for the settings of any other pixel
    get: (): ServerConfig => ({ pixelId: rdt.pixelId, esc }),
    set: (settings: ServerConfig) => {
      esc = settings.esc;
    },
  });
}

function vendor({ loadScript, settings, timeout }: Config, env?: Env) {
  const { window, document } = getEnv<Env>(env);
  return loadVendor(
    // With the id, Reddit answers 404 for one it does not know
    loadScript
      ? `https://www.redditstatic.com/ads/pixel.js?pixel_id=${settings?.pixelId}`
      : undefined,
    () => window.rdt,
    { timeout, document },
  );
}

function pixel(env?: DestinationWeb.Env): Rdt {
  const { rdt } = getEnv(env).window;
  if (!rdt)
    throw new StepError('Reddit Pixel not ready: window.rdt is missing', {
      code: 'vendor-not-ready',
    });
  return rdt;
}

/** The pixel of the last `init`, run or still in the queue. */
function current({ callQueue = [], pixelId }: Rdt): string | undefined {
  const inits = Array.from(callQueue).filter((call) => call[0] === 'init');
  return inits.length ? String(inits[inits.length - 1][1]) : pixelId;
}

/** Reddit's script sends every event to one pixel, the one of the last `init`. */
function select(
  rdt: Rdt,
  { own }: Page,
  pixelId: Settings['pixelId'],
  running = current(rdt),
): void {
  if (running && running !== pixelId && !own.has(running))
    throw new StepError(
      `Reddit Pixel ${running} runs on this page, not ${pixelId}: Reddit takes one at a time. Remove its tag, or give it a destination of its own`,
      { code: 'config' },
    );
  own.add(pixelId);
  return running === pixelId ? undefined : rdt('init', pixelId);
}

export const destinationReddit: Destination = {
  type: 'reddit',

  config: {},

  async init({ config, env, collector, logger, id }) {
    const { pixelId } = config.settings ?? {};
    if (!pixelId)
      throw new StepError('Reddit Pixel needs settings.pixelId', {
        code: 'config',
      });
    const { window } = getEnv<Env>(env);
    const page = pageOf(window);
    const step = stepId('destination', id);
    // Only with our script: Reddit's snippet stops when window.rdt exists
    if (config.loadScript) setup(window);
    const rdt = pixel(env);
    const running = current(rdt);
    const isDouble =
      config.loadScript && running === pixelId && !page.own.has(pixelId);
    await stepCall(
      () => select(rdt, page, pixelId, running),
      'vendor-not-ready',
      'Reddit Pixel init failed',
    );
    if (!config.loadScript) return;

    if (isDouble)
      reportCause(
        collector,
        logger,
        { step, code: 'config' },
        `Reddit Pixel ${pixelId} was already started on this page: what its tag sends too, Reddit gets twice. Remove that tag`,
        {},
      );
    withoutAutomatic(rdt);
    // A page with one event would never say it: its call waits in the queue
    vendor(config, env)
      .ready()
      .catch(({ code }: StepError) =>
        reportCause(
          collector,
          logger,
          { step, code },
          code === 'vendor-timeout'
            ? "Reddit's script has not answered yet: the events of this page wait for it and may be lost"
            : `Reddit's script did not load: something blocks it, or Reddit does not know pixel ${pixelId}. The events of this page may be lost`,
          {},
        ),
      );
  },

  async push(event, context) {
    const { config, env, rule } = context;
    if (!rule?.silent) {
      vendor(config, env).check();
      const rdt = pixel(env);
      const [name, data] = buildEvent(event, context);
      const page = pageOf(getEnv(env).window);
      const { pixelId = '' } = config.settings ?? {};
      await stepCall(
        // Both at once: another step's event would get in between
        () =>
          Promise.all([
            // The stand-in of a simulation has no pixel and gets the event only
            current(rdt) && select(rdt, page, pixelId),
            rdt('track', name, data),
          ]),
        'transport',
        'Reddit Pixel call failed',
      );
    }
  },

  /** Reddit has no consent command. Its cookies are all it lets go of. */
  async on(type, { config, data, env, collector }) {
    const required = config.consent;
    if (type !== 'consent' || !required || !isObject(data)) return;
    if (!Object.keys(required).some((key) => key in data)) return;

    const page = pageOf(getEnv(env).window);
    const isDenied = getGrantedConsent(required, collector.consent) === false;
    if (isDenied === !!page.cookiesOff) return;
    await stepCall(
      () =>
        pixel(env)(
          isDenied ? 'disableFirstPartyCookies' : 'enableFirstPartyCookies',
        ),
      'consent-not-applied',
      'Reddit Pixel did not take the consent update',
    );
    page.cookiesOff = isDenied;
  },
};

export default destinationReddit;
