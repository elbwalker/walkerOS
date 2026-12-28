import type { WalkerOS } from '@walkeros/core';
import {
  clone,
  getGrantedConsent,
  isObject,
  isString,
  mappedData,
  reportCause,
  resolveDestinationTimeout,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import { getEnv, loadVendor } from '@walkeros/web-core';
import type {
  AdStorage,
  Config,
  Context,
  Destination,
  Env,
  Tag,
} from './types';

export * as DestinationBing from './types';

const SCRIPT_SRC = 'https://bat.bing.com/bat.js';

interface State {
  tag: Tag;
  /** Of the newest push: an older one must not end the wait for it. */
  deadline: number;
  running?: Promise<void>;
  consent?: AdStorage;
}

/** By config: steps may share one settings object, and each has its own tag. */
const states = new WeakMap<object, State>();

function vendor(config: Config, env?: Env) {
  const { window, document } = getEnv<Env>(env);
  return loadVendor(
    config.loadScript ? SCRIPT_SRC : undefined,
    () => window.UET,
    // Without a charset Microsoft's hashes are wrong on a page that is not UTF-8
    { timeout: config.timeout, attributes: { charset: 'utf-8' }, document },
  );
}

function signalConsent(
  state: State,
  required?: WalkerOS.Consent,
  current?: WalkerOS.Consent,
): void {
  if (!required) return;
  const consent = getGrantedConsent(required, current) ? 'granted' : 'denied';
  if (state.consent === consent) return;
  state.tag.push('consent', 'update', { ad_storage: consent });
  state.consent = consent;
}

const tooLate = () =>
  new StepError('Microsoft Ads tag did not start in time', {
    code: 'vendor-timeout',
  });

/** A value refused before the tag runs ends all sending of the page. */
async function untilRunning(state: State): Promise<void> {
  while (state.tag.uetLoaded === false) {
    if (Date.now() >= state.deadline) throw tooLate();
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

async function runningState({ config, env, collector }: Context) {
  const deadline = Date.now() + resolveDestinationTimeout(config.timeout);
  const UET = await vendor(config, env).ready();

  let state = states.get(config);
  if (!state) {
    state = {
      deadline,
      tag: new UET({
        ti: config.settings?.tagId ?? '',
        disableAutoPageView: true,
        // Google's consent state on the page would replace the visitor's grant
        ...(config.consent && { enableAutoConsent: false }),
        q: [],
      }),
    };
    // Kept only once it knows the consent, so no event leaves without it
    signalConsent(state, config.consent, collector.consent);
    states.set(config, state);
  }

  // One wait for all pushes, so events leave in the order they came
  const current = state;
  current.deadline = deadline;
  current.running =
    current.running ??
    untilRunning(current).catch((error) => {
      current.running = undefined;
      throw error;
    });
  await current.running;

  // The collector has reported this push as timed out: it must not go out now
  if (Date.now() >= deadline) throw tooLate();
  return current;
}

/** Whether the page runs another tag with this id (`beaconParams` is undocumented). */
function isDoubled(tagId: string | undefined, env?: Env): boolean {
  const { uetq } = getEnv<Env>(env).window;
  if (!isObject(uetq) || !isObject(uetq.beaconParams)) return false;
  return String(uetq.beaconParams.ti) === tagId;
}

function pagePath(event: WalkerOS.Event, env?: Env): string | undefined {
  const href = event.source?.url || getEnv<Env>(env).window.location?.href;
  if (!href) return undefined;
  const { pathname, search, hash } = new URL(href);
  return pathname + search + hash;
}

/** What Microsoft keeps of a page view. */
const PAGE_VIEW_KEYS = [
  'page_path',
  'page_title',
  'page_location',
  'pid',
  'rep',
  'tpp',
  'gtm_tag_source',
];

/** The keys Microsoft drops or changes without a message. */
function changedKeys(name: string, params: WalkerOS.AnyObject): string[] {
  const keys = Object.keys(params).filter((key) =>
    name === 'page_view'
      ? !PAGE_VIEW_KEYS.includes(key)
      : key === 'value' ||
        (['revenue_value', 'event_value', 'ecomm_totalvalue'].includes(key) &&
          String(params[key]).includes(',')),
  );
  if (isString(params.page_path) && !params.page_path.startsWith('/'))
    keys.push('page_path');
  const ph = isObject(params.pid) ? params.pid.ph : undefined;
  if (ph && String(ph).replace(/\D/g, '').length < 11) keys.push('pid.ph');
  return keys;
}

/** Such as a `pid` of a visitor without email and phone. */
const isEmpty = (value: unknown) =>
  isObject(value) && !Object.keys(value).length;

function eventName(event: WalkerOS.Event, name?: string): string {
  if (isString(name)) return name;
  return event.name === 'page view' ? 'page_view' : event.name;
}

/** `event_id` is no default for an empty name: Microsoft takes only revenue there. */
function eventParams(
  name: string,
  event: WalkerOS.Event,
  data: WalkerOS.AnyObject,
  env?: Env,
): WalkerOS.AnyObject {
  if (name === 'page_view') return { page_path: pagePath(event, env), ...data };
  return name ? { event_id: event.id, ...data } : data;
}

async function send(event: WalkerOS.Event, context: Context): Promise<void> {
  const { config, rule, collector, logger, id, env } = context;
  const step = stepId('destination', id);

  // The script writes into the object it gets, also into a fixed value's own
  const data = clone(mappedData(context, { object: true }).data ?? {});
  const name = eventName(event, rule?.name);
  const params = eventParams(name, event, data, env);
  if (name === 'page_view' && !params.page_path)
    throw new StepError('Microsoft Ads page view has no page_path', {
      code: 'missing-input',
    });
  if (!name && Object.values(params).every(isEmpty))
    throw new StepError('Microsoft Ads event has no name and no data', {
      code: 'missing-input',
    });

  const state = await runningState(context);

  if (isDoubled(config.settings?.tagId, env))
    reportCause(
      collector,
      logger,
      { step, code: 'config' },
      'Another Microsoft Ads tag with this tag ID runs on the page: page views count twice',
      {},
    );

  const keys = changedKeys(name, params);
  if (keys.length)
    reportCause(
      collector,
      logger,
      { step, code: 'mapping' },
      `Microsoft Ads drops or changes ${keys.join(', ')}`,
      { event: event.name, keys },
      'warn',
    );

  try {
    await state.tag.push('event', name, params);
  } catch (cause) {
    throw new StepError('Microsoft Ads refused the event', {
      code: 'transport',
      retryable: false,
      cause,
    });
  }
}

export const destinationBing: Destination = {
  type: 'bing',

  config: {},

  init({ config, env }) {
    if (!config.settings?.tagId)
      throw new StepError('Microsoft Ads needs settings.tagId', {
        code: 'config',
      });
    vendor(config, env);
  },

  async push(event, context) {
    if (!context.rule?.silent) await send(event, context);
  },

  async on(type, { config, data, collector }) {
    const required = config.consent;
    if (type !== 'consent' || !required || !isObject(data)) return;
    if (!Object.keys(required).some((key) => key in data)) return;

    const state = states.get(config);
    if (state)
      await stepCall(
        () => signalConsent(state, required, collector.consent),
        'consent-not-applied',
        'Microsoft Ads did not take the consent update',
      );
  },
};

export default destinationBing;
