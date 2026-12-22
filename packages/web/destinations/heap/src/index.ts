import type { Logger, Mapping as WalkerOSMapping } from '@walkeros/core';
import {
  getGrantedConsent,
  getMappingValue,
  isArray,
  isObject,
  isString,
  mappedData,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';
import {
  claimVendorAccount,
  getEnv,
  loadVendor,
  VENDOR_SCRIPT_MARKER,
} from '@walkeros/web-core';
import type {
  Destination,
  HeapConfig,
  HeapSDK,
  Mapping,
  Settings,
} from './types';

// Types export
export * as DestinationHeap from './types';

/** The classic Heap SDK `loadScript` loads. */
const scriptSrc = (appId: string) =>
  `https://cdn.heapanalytics.com/js/heap-${appId}.js`;

/** The settings Heap reads once, when its script loads. */
const loadSettings = [
  'disableTextCapture',
  'secureCookie',
  'heapConfig',
] as const;

/**
 * The loaded SDK, or the array either Heap snippet leaves on window.heap
 * before Heap loads: both carry the six methods the destination calls.
 */
function isHeapSDK(value: unknown): value is HeapSDK {
  return (
    typeof value === 'object' &&
    value !== null &&
    [
      'track',
      'identify',
      'resetIdentity',
      'addUserProperties',
      'addEventProperties',
      'clearEventProperties',
    ].every((key) => typeof Reflect.get(value, key) === 'function')
  );
}

/**
 * The Heap SDK: the caller-provided mock (tests) via env.window.heap,
 * otherwise window.heap once it is the SDK (the page's snippet or the
 * loaded classic SDK), never the loader object init leaves there.
 */
function getHeap(env: unknown): HeapSDK | undefined {
  const mock =
    isObject(env) && isObject(env.window) ? env.window.heap : undefined;
  if (isHeapSDK(mock)) return mock;
  const { heap } = getEnv().window;
  return isHeapSDK(heap) ? heap : undefined;
}

/**
 * The classic SDK replays no object stub, so a push waits until the script
 * `loadVendor` injected (`loadScript`) has loaded; without it the page loads
 * Heap and each push finds it (its snippet included) or fails
 * `vendor-not-ready`.
 */
function vendor(
  appId: string | undefined,
  loadScript: boolean | undefined,
  env: DestinationWeb.Env | undefined,
  timeout?: number,
) {
  return loadVendor(
    loadScript && appId ? scriptSrc(appId) : undefined,
    () => getHeap(env),
    { timeout, document: getEnv(env).document },
  );
}

/**
 * Calls `report` with each key whose value Heap does not take: string,
 * number and boolean, and lists where `lists` (track, addEventProperties).
 */
function reportHeapValues(
  properties: Record<string, unknown>,
  lists: boolean,
  report: (key: string) => void,
): void {
  for (const [key, value] of Object.entries(properties)) {
    const type = typeof value;
    if (type === 'string' || type === 'number' || type === 'boolean') continue;
    if (lists && isArray(value)) continue;
    report(key);
  }
}

/** The user properties last sent to each Heap SDK, as JSON. */
const sentUserProperties = new WeakMap<HeapSDK, string>();

/** Settings whose identify set an id: once it resolves none, it is released. */
const identified = new WeakSet<Partial<Settings>>();

const send = (fn: () => unknown) =>
  stepCall(fn, 'transport', 'Heap call failed');

export const destinationHeap: Destination = {
  type: 'heap',

  config: {},

  init({ config, env, logger }) {
    const settings = config.settings;
    if (!settings?.appId)
      throw new StepError('Heap needs settings.appId', { code: 'config' });
    const { appId } = settings;
    const { document } = getEnv(env);
    const { window } = getEnv();

    // The classic SDK reads appid and config from window.heap on load.
    const heapConfig: HeapConfig = {
      disableTextCapture: settings.disableTextCapture ?? true,
      ...(settings.secureCookie !== undefined && {
        secureCookie: settings.secureCookie,
      }),
      ...settings.heapConfig,
    };
    // The page runs one Heap app, which reads its config once on load
    if (config.loadScript)
      claimVendorAccount('heap', appId, document, heapConfig);

    // The page's own Heap: a window.heap no Heap script of walkerOS put there.
    const scripts = document
      ? Array.from(document.querySelectorAll(`script[${VENDOR_SCRIPT_MARKER}]`))
      : [];
    const ours = scripts.some(
      (script) => script.getAttribute('src') === scriptSrc(appId),
    );
    const page = ours ? undefined : window.heap;
    const pageApp = page && (page.appid || page.envId);
    const set = loadSettings.filter((key) => settings[key] !== undefined);
    const warn = (message: string) => logger.warn(message, {});
    // Text the settings keep out of Heap and Heap captures is an ERROR
    const notApplied = (key: string, reason: string) =>
      logger[key === 'disableTextCapture' ? 'error' : 'warn'](
        `Heap ${key} not applied${reason}`,
        { setting: key },
      );

    if (pageApp && pageApp !== appId) {
      warn(
        `Heap app ${pageApp} already runs on this page: app ${appId} is not loaded`,
      );
    } else if (!config.loadScript) {
      set.forEach((key) => notApplied(key, ' without loadScript'));
    } else if (page) {
      warn('Heap already runs on this page: loadScript adds a second Heap SDK');
      // disableTextCapture applies by default, the others only when set.
      new Set(['disableTextCapture', ...set]).forEach((key) =>
        notApplied(key, ': Heap ran before this destination'),
      );
    } else {
      window.heap = { appid: appId, config: heapConfig };
    }

    vendor(appId, config.loadScript, env, config.timeout);
  },

  async push(event, context) {
    const { config, env, rule, collector, logger, id } = context;
    const settings: Partial<Settings> = config.settings || {};
    const heap = await vendor(
      settings.appId,
      config.loadScript,
      env,
      config.timeout,
    ).ready();
    const mappingSettings: Mapping = rule?.settings || {};
    const resolve = (value: boolean | WalkerOSMapping.Value) =>
      typeof value === 'boolean'
        ? value
        : getMappingValue(event, value, { collector });
    // A value Heap cannot take is sent as mapped, with one WARN naming it.
    const warn = (message: string, mappingKey: string) =>
      reportCause(
        collector,
        logger,
        { step: stepId('destination', id), code: 'mapping' },
        message,
        { event: event.name, mappingKey },
        'warn',
      );
    // Properties that resolve to no object make no call: one not-sent line.
    const isProperties = (
      value: unknown,
      mappingKey: string,
    ): value is Record<string, unknown> => {
      if (isObject(value)) return true;
      if (value !== undefined)
        reportCause(
          collector,
          logger,
          { step: stepId('destination', id), code: 'not-sent' },
          `Heap ${mappingKey} is not an object and is not sent`,
          { event: event.name, mappingKey },
        );
      return false;
    };
    const reportProperties = (
      properties: Record<string, unknown>,
      lists: boolean,
      what: string,
    ) =>
      reportHeapValues(properties, lists, (key) =>
        warn(
          `Heap ${what} ${key} is no string, number${lists ? ', boolean or list' : ' or boolean'}`,
          key,
        ),
      );

    // 1. A person change: a fresh anonymous user without the event
    //    properties and user properties the last person left.
    if (
      mappingSettings.reset !== undefined &&
      (await resolve(mappingSettings.reset))
    ) {
      await send(() => heap.resetIdentity());
      await send(() => heap.clearEventProperties());
      sentUserProperties.delete(heap);
      identified.delete(settings);
    }

    // 2. Identify - rule-level wins over destination-level. The id
    //    settings.identify set is released once it resolves none (a withdrawn
    //    consent, a logout); a rule's identify says nothing about other events.
    const identifyMapping = mappingSettings.identify ?? settings.identify;
    if (identifyMapping !== undefined) {
      const identity = await resolve(identifyMapping);
      if (identity !== undefined && identity !== '') {
        if (!isString(identity)) warn('Heap identify is no string', 'identify');
        await send(() => heap.identify(identity));
        if (identifyMapping === settings.identify) identified.add(settings);
      } else if (
        identifyMapping === settings.identify &&
        identified.has(settings)
      ) {
        await send(() => heap.resetIdentity());
        sentUserProperties.delete(heap);
        identified.delete(settings);
      }
    }

    // 3. User properties - rule-level wins over destination-level; sent only
    //    when they changed, as Heap limits these requests per identity.
    const userPropsMapping =
      mappingSettings.userProperties ?? settings.userProperties;
    if (userPropsMapping !== undefined) {
      const properties = await resolve(userPropsMapping);
      if (
        isProperties(properties, 'userProperties') &&
        Object.keys(properties).length
      ) {
        const json = JSON.stringify(properties);
        if (sentUserProperties.get(heap) === json) {
          logger.debug(
            'Heap skipped addUserProperties: userProperties unchanged',
          );
        } else {
          reportProperties(properties, false, 'user property');
          await send(() => heap.addUserProperties(properties));
          sentUserProperties.set(heap, json);
        }
      }
    }

    // 4. Clear persistent event properties, before adding them, as Heap asks.
    if (
      mappingSettings.clearEventProperties !== undefined &&
      (await resolve(mappingSettings.clearEventProperties))
    )
      await send(() => heap.clearEventProperties());

    // 5. Persistent event properties.
    if (mappingSettings.eventProperties !== undefined) {
      const properties = await resolve(mappingSettings.eventProperties);
      if (isProperties(properties, 'eventProperties')) {
        reportProperties(properties, true, 'property');
        await send(() => heap.addEventProperties(properties));
      }
    }

    // 6. Default track - unless rule.silent is set.
    if (rule?.silent !== true) {
      const eventName = isString(rule?.name) ? rule.name : event.name;
      const { data: properties = {} } = mappedData(context, { object: true });
      reportProperties(properties, true, 'property');
      await send(() => heap.track(eventName, properties));
    }
  },

  // The destination's required consent decides, as it gates the pushes. The
  // call waits for the loaded SDK and uses Heap's switch: heap.js 5's
  // stopTracking, or the classic SDK's documented heap.loaded flag.
  async on(type, { config, data, env, collector, logger }) {
    const required = config.consent;
    if (type !== 'consent' || !required || !isObject(data)) return;
    if (!Object.keys(required).some((key) => key in data)) return;
    const granted = getGrantedConsent(required, collector.consent) !== false;

    const settings = isObject(config.settings) ? config.settings : {};
    const appId = isString(settings.appId) ? settings.appId : undefined;
    const heap = await vendor(appId, config.loadScript, env, config.timeout)
      .ready()
      .catch(() => undefined);
    // Without a loaded Heap nothing collects, so there is nothing to tell.
    if (!heap) return;

    await stepCall(
      () => toggle(heap, granted, logger),
      'consent-not-applied',
      'Heap did not take the consent update',
    );
  },
};

function toggle(heap: HeapSDK, granted: boolean, logger: Logger.Instance) {
  if (granted) {
    if (heap.startTracking) return heap.startTracking();
    // heap.js 5 defines no startTracking: its stop holds until the page unloads.
    if (heap.stopTracking) {
      if (heap.loaded === false)
        logger.warn(
          "Heap's stopTracking holds until the page unloads: the grant applies from the next page",
        );
      return;
    }
    if (typeof heap.loaded === 'boolean') heap.loaded = true;
    return;
  }
  if (heap.stopTracking) return heap.stopTracking();
  if (typeof heap.loaded === 'boolean') {
    heap.loaded = false;
    return;
  }
  throw new StepError('Heap has no tracking switch for the revocation', {
    code: 'consent-not-applied',
  });
}

export default destinationHeap;
