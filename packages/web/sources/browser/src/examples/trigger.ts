import type { Trigger, Collector } from '@walkeros/core';
import { isArray, isObject, isString } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { createRegistry, handleTrigger } from '../trigger';
import { settingsFrom } from '../config';
import type { Context } from '../types';

type BrowserTriggerType =
  | 'load'
  | 'history'
  | 'click'
  | 'submit'
  | 'hover'
  | 'scroll'
  | 'impression'
  | 'visible'
  | 'wait'
  | 'pulse';

interface LoadOptions {
  url?: string;
  title?: string;
  referrer?: string;
}

interface BrowserInput {
  trigger: string;
  url?: string;
  title?: string;
  referrer?: string;
  element?: string;
  attributes?: Record<string, string>;
  children?: Record<string, string>[];
  context?: Record<string, unknown>;
  globals?: Record<string, unknown>;
}

/**
 * Browser source createTrigger.
 *
 * Injects HTML into the DOM, lazily starts the flow, then calls
 * handleTrigger directly, the same convergence point as production.
 * For load triggers, the source's DOM scan during startFlow handles
 * event capture automatically.
 *
 * @example
 * const { trigger } = await createTrigger(config);
 * await trigger('click', 'button')('<button data-elb="cta" data-elbaction="click">Click</button>');
 *
 * @example
 * // Impression trigger, handleTrigger reads data-elbaction directly
 * await trigger('impression', '[data-elb="promotion"]')('<div data-elb="promotion" data-elb-promotion="id:spring" data-elbaction="impression:visible">Ad</div>');
 *
 * @example
 * // Route change, for a source with `history: true`: lands on `url`, then
 * // pushes `path`
 * await trigger('history', { url: 'https://example.com/docs', path: '/pricing' })('');
 */
const createTrigger: Trigger.CreateFn<string, void> = async (
  config: Collector.InitConfig,
  options?: unknown,
) => {
  const sourceId =
    (isObject(options) && isString(options.sourceId) && options.sourceId) ||
    'browser';
  let flow: Trigger.FlowHandle | undefined;
  const doc = document;
  const win = window;

  const trigger: Trigger.Fn<string, void> =
    (type?: string, opts?: unknown) => async (content: string) => {
      // 1. Set up environment for load triggers (URL, title, referrer)
      if (type === 'load' || type === 'history' || !type) {
        const loadOpts = readLoadOptions(opts);
        if (loadOpts.url) {
          const urlObj = new URL(loadOpts.url);
          win.history.replaceState({}, '', urlObj.pathname);
        }
        if (loadOpts.title) doc.title = loadOpts.title;
        if (loadOpts.referrer) {
          Object.defineProperty(doc, 'referrer', {
            value: loadOpts.referrer,
            configurable: true,
          });
        }
      }

      // 2. Inject HTML content into DOM, replaces to create fresh state
      if (content) doc.body.innerHTML = content;

      // 3. Lazy startFlow, first call initializes the flow
      //    Default run: true so sources scan the DOM and set up listeners
      if (!flow) {
        const result = await startFlow({ ...config, run: config.run ?? true });
        flow = { collector: result.collector, elb: result.elb };
      }

      // 4. For load triggers, source already scanned DOM during init, done
      if (!type || type === 'load') return;

      // A route change runs within microtasks of the push, so one task later
      // its page view has been sent.
      if (type === 'history') {
        const path = isObject(opts) ? stringOf(opts.path) : undefined;
        if (path) win.history.pushState({}, '', path);
        await new Promise((resolve) => setTimeout(resolve, 0));
        return;
      }

      // 5. Find target element
      const selector = typeof opts === 'string' ? opts : undefined;
      const target = selector ? doc.querySelector(selector) : null;

      if (!target) {
        console.warn(`Trigger: element not found for selector "${selector}"`);
        return;
      }

      // 6. Build context from live source instance
      const source = flow.collector.sources[sourceId];
      if (!source) {
        console.warn(`Trigger: source "${sourceId}" not found in collector`);
        return;
      }

      // handleTrigger reads the settings and the two exits only, so this
      // registry stays empty: it never wires a listener, a timer or an
      // observer.
      //
      // `push` goes straight to `collector.push`, deliberately short-circuiting
      // the source pipeline: step-example recording captures what the
      // translation layer produces, not what a flow's `next`/`before` chain
      // would then do to it. This is also the terminus events already reached
      // here, so recorded output is unchanged.
      const context: Context = {
        elb: flow.elb,
        push: flow.collector.push,
        settings: settingsFrom(source.config.settings),
        registry: createRegistry(),
        logger: flow.collector.logger,
      };

      // 7. Call handleTrigger directly, same convergence point as production
      await handleTrigger(context, target, type);
    };

  return {
    get flow() {
      return flow;
    },
    trigger,
  };
};

/**
 * Browser source trigger (legacy).
 * Converts step example `in` data into DOM elements and dispatches events.
 */
const trigger = (
  input: unknown,
  env: Record<string, unknown>,
): void | (() => void) => {
  const data = readInput(input);
  const doc = env.document;
  const win = env.window;
  if (!data || !isDocument(doc) || !isWindow(win)) return;

  const injectDOM = () => {
    if (!data.attributes) return;

    const tag = data.element?.match(/^(\w+)/)?.[1] || 'div';
    const el = doc.createElement(tag);

    for (const [key, value] of Object.entries(data.attributes)) {
      el.setAttribute(key, value);
    }

    if (data.children) {
      for (const childAttrs of data.children) {
        const child = doc.createElement('div');
        for (const [key, value] of Object.entries(childAttrs)) {
          child.setAttribute(key, value);
        }
        el.appendChild(child);
      }
    }

    doc.body.appendChild(el);
    return el;
  };

  const isLoad = !data.trigger || data.trigger === 'load';

  if (isLoad) {
    if (data.url) {
      const urlObj = new URL(data.url);
      win.history.replaceState({}, '', urlObj.pathname);
    }
    if (data.title) {
      doc.title = data.title;
    }
    if (data.referrer) {
      Object.defineProperty(doc, 'referrer', { value: data.referrer });
    }
    injectDOM();
    return;
  }

  // Interactive triggers: inject DOM and dispatch event AFTER source init
  return () => {
    const el = injectDOM();
    if (!el) return;

    switch (data.trigger) {
      case 'click':
        el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        break;
      case 'submit':
        el.dispatchEvent(new Event('submit', { bubbles: true }));
        break;
      case 'hover':
        el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        break;
      case 'scroll':
        win.dispatchEvent(new Event('scroll'));
        break;
    }
  };
};

function stringOf(value: unknown): string | undefined {
  return isString(value) ? value : undefined;
}

function stringsOf(value: unknown): Record<string, string> | undefined {
  if (!isObject(value)) return undefined;
  const strings: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (isString(entry)) strings[key] = entry;
  }
  return strings;
}

function readLoadOptions(value: unknown): LoadOptions {
  if (!isObject(value)) return {};
  return {
    url: stringOf(value.url),
    title: stringOf(value.title),
    referrer: stringOf(value.referrer),
  };
}

function readInput(value: unknown): BrowserInput | undefined {
  if (!isObject(value)) return undefined;
  const children = isArray(value.children)
    ? value.children.map(stringsOf).filter(isDefinedRecord)
    : undefined;
  return {
    ...readLoadOptions(value),
    trigger: stringOf(value.trigger) ?? '',
    element: stringOf(value.element),
    attributes: stringsOf(value.attributes),
    children,
  };
}

function isDefinedRecord(
  value: Record<string, string> | undefined,
): value is Record<string, string> {
  return value !== undefined;
}

function isDocument(value: unknown): value is Document {
  return (
    typeof value === 'object' && value !== null && 'createElement' in value
  );
}

function isWindow(value: unknown): value is Window {
  return (
    typeof value === 'object' && value !== null && 'addEventListener' in value
  );
}

export { createTrigger, trigger };
