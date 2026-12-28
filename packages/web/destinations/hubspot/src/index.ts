import type { WalkerOS } from '@walkeros/core';
import type {
  ConsentCommand,
  Context,
  Destination,
  Env,
  Person,
  Queue,
  Settings,
  TrackingCommand,
} from './types';
import {
  getGrantedConsent,
  isArray,
  isObject,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import { claimVendorAccount, getEnv, loadVendor } from '@walkeros/web-core';
import { buildEvent, buildPerson, newReport, tell } from './event';

export * as DestinationHubspot from './types';

type Window = Env['window'];

/** What HubSpot knows on a page, by any step: its script runs there once. */
interface Page {
  /** The address of the last page view. */
  url?: string;
  person?: Person;
  granted?: boolean;
  /** HubSpot's consent script has the consent, or will never have it. */
  told?: boolean;
  /** Brings HubSpot's analytics script, held back until then. */
  start?: () => void;
  /** HubSpot's loader or its analytics script did not load. */
  blocked?: boolean;
}

/** The id under which HubSpot's loader looks for its analytics script. */
const ANALYTICS = 'hs-analytics';

const LOADER = /(?:hs-scripts\.com|\/hs\/scriptloader)\/(\d+)\.js/;

const pages = new WeakMap<object, Page>();

function pageOf(window: object): Page {
  const page = pages.get(window) ?? {};
  pages.set(window, page);
  return page;
}

const scriptSrc = ({ hubId, region, businessUnitId }: Partial<Settings>) =>
  `https://js${region ? `-${region}` : ''}.hs-scripts.com/${hubId}.js${
    businessUnitId ? `?businessUnitId=${businessUnitId}` : ''
  }`;

const scriptsOf = (document: Document) =>
  Array.from(document.querySelectorAll('script'));

const scriptById = (document: Document, id: string) =>
  scriptsOf(document).find((script) => script.getAttribute('id') === id);

const hubOf = (script: Element) =>
  LOADER.exec(script.getAttribute('src') ?? '')?.[1];

/** HubSpot's loaders on the page, whoever put them there. */
const loadersOn = (document: Document) => scriptsOf(document).filter(hubOf);

/** HubSpot's loader skips a script whose id it finds on the page. */
function keepOut(document: Document, id: string) {
  if (scriptById(document, id)) return;
  const placeholder = document.createElement('script');
  placeholder.setAttribute('id', id);
  document.head.appendChild(placeholder);
}

/** A plain array until HubSpot's script starts and takes over its push. */
const isWaiting = (queue: Queue<TrackingCommand>) =>
  queue.push === Array.prototype.push;

/** Brings the analytics script once the consent is a yes and HubSpot has it. */
function startAnalytics(page: Page) {
  if (!page.granted || !page.told) return;
  const { start } = page;
  page.start = undefined;
  start?.();
}

/**
 * HubSpot goes on sending page views and events after a no, with the address
 * and the email. Only doNotTrack stops them, by a cookie a yes takes back.
 */
async function tellConsent(window: Window, granted: boolean) {
  const page = pageOf(window);
  page.granted = granted;
  // Without it HubSpot's own banner setting replaces what we say
  window.disableHubSpotCookieBanner = true;
  const queue: Queue<TrackingCommand> = window._hsq ?? [];
  const consent: Queue<ConsentCommand> = window._hsp ?? [];
  window._hsq = queue;
  window._hsp = consent;
  await Promise.all([
    consent.push([
      'setHubSpotConsent',
      { analytics: granted, advertisement: granted, functionality: granted },
    ]),
    queue.push(granted ? ['doNotTrack', { track: true }] : ['doNotTrack']),
  ]);
  startAnalytics(page);
}

/** HubSpot merges a person into the last one, so another one starts anew. */
function identify(page: Page, person: Person): TrackingCommand | undefined {
  const known = page.person;
  const key = ({ email }: Person) => email.trim().toLowerCase();
  if (known && key(known) !== key(person)) {
    page.person = { ...person };
    // In the queue a function keeps its place among the events
    return (tracker) => {
      tracker.resetVisitorIdentity?.();
      tracker.identify(person);
    };
  }
  if (
    known &&
    Object.entries(person).every(([name, value]) => known[name] === value)
  )
    return undefined;
  page.person = { ...known, ...person };
  // A waiting queue runs its identify commands first, also before a function
  return known ? (tracker) => tracker.identify(person) : ['identify', person];
}

/** Path and query: a route can be a query alone. */
const pathOf = (url = '') => url.replace(/^\w+:\/\/[^/]+|#.*$/g, '') || '/';

const pathnameOf = (url?: string) => pathOf(url).split('?')[0];

/**
 * The address HubSpot has counted. A script of the page runs before the yes, so
 * a route can have come since then. A query alone is no route: pages take the
 * campaign out of the address.
 */
function countedUrl(
  { _hsq, __hsPixelLog, location }: Window,
  { cookie }: Document,
): string | undefined {
  const sent = isArray(__hsPixelLog) ? __hsPixelLog : [];
  const view = sent.filter(({ k }) => k === 1).pop();
  // An earlier no kept the page view back. A script still to start sends its
  // own one after the yes.
  if (!view && _hsq && !isWaiting(_hsq) && /__hs_do_not_track=yes/.test(cookie))
    return undefined;
  const counted = new URLSearchParams(view?.u?.split('?')[1]).get('pu');
  return counted && pathnameOf(counted) !== pathnameOf(location?.href)
    ? counted
    : location?.href;
}

async function send(event: WalkerOS.Event, context: Context): Promise<void> {
  const { config, rule, env, logger } = context;
  const isView = event.entity === 'page' && event.action === 'view';
  // HubSpot takes any name without an answer and stores the ones it knows
  if (!rule && !isView) {
    logger.debug('HubSpot skipped an event no rule maps', {
      event: event.name,
    });
    return;
  }
  const { window } = getEnv<Env>(env);
  const page = pageOf(window);
  if (page.blocked)
    throw new StepError("HubSpot's tracking code failed to load", {
      code: 'vendor-not-loaded',
    });
  const queue = window._hsq;
  if (!queue)
    throw new StepError('HubSpot not ready: window._hsq is missing', {
      code: 'vendor-not-ready',
    });

  const report = newReport();
  const person = await buildPerson(event, context, report);
  const { eventName, properties } = rule?.settings ?? {};
  const isEvent = !isView || !!eventName || !!rule?.name;
  const custom =
    isEvent && !rule?.silent
      ? await buildEvent(event, context, report)
      : undefined;
  if (!isEvent && (rule?.data !== undefined || properties !== undefined))
    report.leftOut.push(
      'data of a page view (add a settings.eventName to send them as an event)',
    );
  if (page.granted === false) report.leftOut.push('event after a no');
  tell(report, event, context);

  // No await from here on: another event would get in between
  const calls: TrackingCommand[] = [];
  const told = person && identify(page, person);
  if (told) calls.push(told);
  else if (person)
    logger.debug('HubSpot skipped identify: identify unchanged', {
      event: event.name,
    });
  const url = window.location?.href ?? event.source?.url;
  const isNew = isView && !rule?.silent && page.url !== url;
  if (isNew) {
    page.url = url;
    calls.push(['setPath', pathOf(url)]);
  } else if (isView && !rule?.silent)
    logger.debug('HubSpot has the page view of this address already', {
      event: event.name,
    });
  // HubSpot's own first page view still comes, and takes all that waits.
  // A person leaves only with a page view or an event.
  if (!isWaiting(queue) && (isNew || (told && !custom)))
    calls.push(['trackPageView']);
  if (custom) calls.push(['trackCustomBehavioralEvent', custom]);
  await stepCall(
    () => Promise.all(calls.map((call) => queue.push(call))),
    'transport',
    'HubSpot call failed',
  );
}

export const destinationHubspot: Destination = {
  type: 'hubspot',

  config: {},

  async init({ config, env, collector, logger, id }) {
    const { hubId, region, businessUnitId } = config.settings ?? {};
    if (!hubId)
      throw new StepError('HubSpot needs settings.hubId', { code: 'config' });
    const { window, document } = getEnv<Env>(env);
    const page = pageOf(window);
    const hubs = loadersOn(document).map(hubOf);
    const other = hubs.find((hub) => hub !== String(hubId));
    if (other)
      throw new StepError(
        `HubSpot already runs on this page for Hub ID ${other}, not ${hubId}: it takes one account per page`,
        { code: 'config' },
      );
    // An embedded HubSpot form leaves an array without the tracking code
    if (
      !config.loadScript &&
      !hubs.length &&
      (!window._hsq || isWaiting(window._hsq))
    )
      throw new StepError(
        "HubSpot not ready: its tracking code is not on the page. Set loadScript: true, or run HubSpot's code first",
        { code: 'vendor-not-ready' },
      );

    // The page has one of each, also for two steps
    claimVendorAccount('HubSpot', String(hubId), document, {
      region,
      businessUnitId,
      consent: config.consent,
    });
    // HubSpot's script counts the page it starts on by itself
    // Once for all steps: the first one takes the cookie of a no back
    if (!('url' in page)) page.url = countedUrl(window, document);
    const queue: Queue<TrackingCommand> = window._hsq ?? [];
    window._hsq = queue;

    const say = (code: string, message: string) =>
      reportCause(
        collector,
        logger,
        { step: stepId('destination', id), code },
        message,
        {},
      );
    const failed = () => {
      page.blocked = true;
      say(
        'vendor-not-loaded',
        "HubSpot's tracking code failed to load: calls made before it may be lost",
      );
    };
    const watch = () =>
      scriptById(document, ANALYTICS)?.addEventListener('error', failed);
    if (config.loadScript) {
      // It sends every form with an email, also after a no, and pixels of
      // other ad vendors
      keepOut(document, `CollectedForms-${hubId}`);
      window.disabledHsPopups = [...(window.disabledHsPopups ?? []), 'ADS'];
    }
    // The analytics script runs before the larger consent script, and what it
    // sends until then counts as not agreed: the landing page first, with its
    // campaign. So it comes last, by a second run of the loader.
    if (
      config.loadScript &&
      config.consent &&
      !scriptById(document, ANALYTICS)
    ) {
      keepOut(document, ANALYTICS);
      // HubSpot's loader notes the landing page only with that script, and by
      // then a route can have taken the campaign out of the address
      window.__hsInitialUrl = window.__hsInitialUrl ?? window.location?.href;
      page.start = () => {
        scriptById(document, ANALYTICS)?.setAttribute('id', '');
        const loader = document.createElement('script');
        loader.addEventListener('load', watch);
        loader.addEventListener('error', failed);
        loader.src = scriptSrc(config.settings ?? {});
        document.head.appendChild(loader);
      };
      const consent: Queue<ConsentCommand> = window._hsp ?? [];
      window._hsp = consent;
      consent.push([
        'addPrivacyConsentListener',
        () => {
          page.told = true;
          startAnalytics(page);
        },
      ]);
    }
    // Init runs only once the required consent is there
    if (config.consent) await tellConsent(window, true);
    if (!config.loadScript) return;

    const untold = () => {
      if (!page.start || page.told) return;
      page.told = true;
      say(
        'consent-not-applied',
        "HubSpot's consent script (hs-banner.com) did not run: HubSpot counts this visitor as not agreed, without cookies",
      );
      startAnalytics(page);
    };
    // The loader runs before its load event, what it brought runs later
    const loaded = () => {
      watch();
      const banner = scriptById(document, `cookieBanner-${hubId}`);
      if (!banner) return untold();
      banner.addEventListener('error', untold);
      banner.addEventListener('load', () =>
        // It waits for the page itself
        document.readyState === 'loading'
          ? document.addEventListener('DOMContentLoaded', untold)
          : untold(),
      );
    };
    const src = scriptSrc(config.settings ?? {});
    loadVendor(src, () => window._hsq, { timeout: config.timeout, document });
    // A loader of the page itself can be the one that brings the rest
    for (const script of loadersOn(document)) {
      script.addEventListener('load', loaded);
      if (script.getAttribute('src') === src)
        script.addEventListener('error', failed);
    }
  },

  async push(event, context) {
    await send(event, context);
  },

  async on(type, { config, data, env, collector }) {
    const required = config.consent;
    if (type !== 'consent' || !required || !isObject(data)) return;
    if (!Object.keys(required).some((key) => key in data)) return;

    const { window } = getEnv(env);
    const granted = getGrantedConsent(required, collector.consent) !== false;
    await stepCall(
      () => tellConsent(window, granted),
      'consent-not-applied',
      'HubSpot did not take the consent update',
    );
    // HubSpot forgets the person with a no, once its script runs
    if (!granted && window._hsq && !isWaiting(window._hsq))
      pageOf(window).person = undefined;
  },
};

export default destinationHubspot;
