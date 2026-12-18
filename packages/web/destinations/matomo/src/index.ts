import type { Mapping, Destination, Env, Settings } from './types';
import {
  getGrantedConsent,
  getMappingValue,
  isArray,
  isObject,
  isString,
  reportCause,
  stepId,
  StepError,
  stepCall,
} from '@walkeros/core';
import { claimVendorAccount, getEnv, loadVendor } from '@walkeros/web-core';
import { resolveDimensionMap, sequence } from './dimensions';

// Types
export * as DestinationMatomo from './types';

/**
 * Pushes commands onto the queue in one synchronous block, so another
 * event's commands never interleave, then waits for what each push returns.
 */
function pushAll(
  queue: unknown[],
  commands: unknown[][],
  code: string,
  message: string,
): Promise<number[]> {
  return stepCall(
    () => Promise.all(commands.map((command) => queue.push(command))),
    code,
    message,
  );
}

/**
 * matomo.js, injected by `loadVendor` with `loadScript`. `_paq` replays its
 * own queue, so commands are pushed synchronously and only a failed script
 * is reported.
 */
function vendor(url: string | undefined, env?: Env, timeout?: number) {
  return loadVendor(
    url ? `${normalizeUrl(url)}matomo.js` : undefined,
    () => getEnv<Env>(env).window._paq,
    { timeout, document: getEnv<Env>(env).document },
  );
}

export const destinationMatomo: Destination = {
  type: 'matomo',

  config: {},

  async init({ config, env, logger }) {
    const { window, document } = getEnv<Env>(env);
    const { settings = {}, loadScript } = config;
    const { siteId, url } = settings;
    const options: unknown[][] = [];

    // Cookie-free tracking
    if (settings.disableCookies) options.push(['disableCookies']);

    // No browser features (plugins, resolution) in the requests
    if (settings.disableBrowserFeatureDetection)
      options.push(['disableBrowserFeatureDetection']);

    // Enable link tracking by default
    if (settings.enableLinkTracking !== false)
      options.push(['enableLinkTracking']);

    // Heart beat timer for accurate time-on-page
    if (settings.enableHeartBeatTimer)
      options.push(['enableHeartBeatTimer', settings.enableHeartBeatTimer]);

    const commands: unknown[][] = [];
    if (loadScript) {
      // Required only to load and address the tracker
      if (!siteId || !url)
        throw new StepError(
          `Matomo with loadScript needs settings ${[
            ...(siteId ? [] : ['siteId']),
            ...(url ? [] : ['url']),
          ].join(' and ')}`,
          { code: 'config' },
        );

      // `_paq` addresses one tracker, so one setup runs per page
      const trackerUrl = normalizeUrl(url) + 'matomo.php';
      claimVendorAccount('_paq', `${trackerUrl} ${siteId}`, document, options);
      commands.push(['setTrackerUrl', trackerUrl]);
      commands.push(['setSiteId', siteId]);
    } else {
      // The page's own tracker keeps its site and URL
      const loadOnly: Array<keyof Settings> = ['siteId', 'url'];
      for (const key of loadOnly)
        if (settings[key] !== undefined)
          logger.warn(
            `Matomo settings.${key} has no effect without loadScript`,
          );
    }
    commands.push(...options);

    // The Matomo command queue
    window._paq = window._paq || [];
    if (loadScript) vendor(url, env, config.timeout);
    await pushAll(
      window._paq,
      commands,
      'vendor-not-ready',
      'Matomo did not take its setup commands',
    );
  },

  async push(event, { config, rule = {}, data, env, collector, logger, id }) {
    const settings = config.settings || {};
    if (config.loadScript) vendor(settings.url, env, config.timeout).check();
    const queue = getEnv<Env>(env).window._paq;
    if (!queue)
      throw new StepError('Matomo _paq queue missing: init did not run', {
        code: 'vendor-not-ready',
      });

    const eventMapping: Mapping = rule.settings || {};
    const { goalId } = eventMapping;
    const parameters = isArray(data) ? data : [data];

    // Matomo drops a conversion whose goal id is not a positive integer: the
    // hit goes without it, and the cause log reports it once per cause.
    const goal = goalId === undefined || isGoalId(goalId) ? goalId : undefined;
    if (goalId !== undefined && goal === undefined)
      reportCause(
        collector,
        logger,
        { step: stepId('destination', id), code: 'config' },
        'Matomo goal skipped: goalId is not a positive integer',
        { event: event.name, mappingKey: 'goalId' },
      );

    // A tracking flag picks the method, an explicit rule name (already
    // applied to event.name) passes through, and a page view defaults to
    // trackPageView. A silent rule sends none of them, only its goal.
    let command: unknown[] | undefined;
    const page: unknown[][] = [];
    if (rule.silent) {
      command = undefined;
    } else if (eventMapping.siteSearch) {
      command = ['trackSiteSearch', ...parameters];
    } else if (eventMapping.contentImpression) {
      command = ['trackContentImpression', ...parameters];
    } else if (eventMapping.contentInteraction) {
      command = ['trackContentInteraction', ...parameters];
    } else if (rule.name) {
      command = [event.name, ...parameters];
    } else if (event.name === 'page view') {
      // matomo.js reads the URL once, at load: a single-page app's route
      // change needs its referrer and URL set before each page view
      const { referrer } = event.data;
      if (isString(referrer) && referrer)
        page.push(['setReferrerUrl', referrer]);
      const { url } = event.source;
      if (isString(url) && url) page.push(['setCustomUrl', url]);
      // The page title only when the rule maps no data of its own
      command =
        rule.data === undefined
          ? [
              'trackPageView',
              await getMappingValue(event, 'data.title', { collector }),
            ]
          : ['trackPageView', ...parameters];
    } else if (goal === undefined) {
      throw new StepError(
        `Matomo has no command for "${event.name}": map it with a rule name, a tracking flag or a goal, or ignore it`,
        { code: 'missing-input' },
      );
    }

    // Resolve everything first, so this event's commands are pushed in one
    // synchronous block below and never interleave with another event's.
    const goalValue =
      goal !== undefined && eventMapping.goalValue !== undefined
        ? await getMappingValue(event, eventMapping.goalValue, { collector })
        : undefined;

    const crossed: string[] = [];
    const { before, after } = sequence(
      await resolveDimensionMap(
        settings.customDimensions,
        event,
        collector,
        crossed,
      ),
      await resolveDimensionMap(
        eventMapping.customDimensions,
        event,
        collector,
        crossed,
      ),
    );
    if (crossed.length)
      reportCause(
        collector,
        logger,
        { step: stepId('destination', id), code: 'mapping' },
        'Matomo sends mapped values past its documented types',
        { event: event.name, mappingKey: crossed.join(', ') },
        'warn',
      );

    // A silent rule without a goal sends nothing, dimensions included.
    if (command || goal !== undefined)
      await pushAll(
        queue,
        [
          ...before,
          ...(command ? [...page, command] : []),
          // Goal tracking alongside event
          ...(goal !== undefined ? [['trackGoal', goal, goalValue]] : []),
          ...after,
        ],
        'transport',
        'Matomo did not take the event commands',
      );
  },

  // The destination's required consent decides, as it gates the pushes: a
  // revocation stops every tracking request (link tracking included) for the
  // page, a grant resumes them. With disableCookies the grant keeps cookies
  // off.
  async on(type, { config, data, env, collector }) {
    const required = config.consent;
    if (type !== 'consent' || !required || !isObject(data)) return;
    if (!Object.keys(required).some((key) => key in data)) return;
    const queue = getEnv(env).window._paq;
    if (!queue) return;

    const granted = getGrantedConsent(required, collector.consent) !== false;
    const disableCookies =
      isObject(config.settings) && config.settings.disableCookies === true;
    const command = !granted
      ? ['forgetConsentGiven']
      : disableCookies
        ? ['setConsentGiven', false]
        : ['setConsentGiven'];

    await pushAll(
      queue,
      [command],
      'consent-not-applied',
      'Matomo did not take the consent update',
    );
  },
};

// A Matomo goal id, the same rule as the mapping schema.
const GOAL_ID = /^[1-9]\d*$/;

/** A positive integer, as a number or a decimal string. */
function isGoalId(value: unknown): value is string | number {
  if (typeof value === 'number') return Number.isInteger(value) && value > 0;
  return typeof value === 'string' && GOAL_ID.test(value);
}

/** Base URL with exactly one trailing slash. */
function normalizeUrl(url: string): string {
  return `${url.replace(/\/+$/, '')}/`;
}

export default destinationMatomo;
