import type {
  Destination,
  WalkerOS,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import { createLogger, isObject } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { examples } from '../dev';
import type { A7sEventProps, A7sRevenuePayload, Env } from '../types';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';

type CallRecord = [string, ...unknown[]];

const initOwn = applyExample(examples.step.init);
const initConfig = { ...initOwn.config, settings: initOwn.settings };
const initOut = (examples.step.init.out ?? []) as ReadonlyArray<CallRecord>;

const noopLogger = createLogger();

/**
 * Spy: captures push-side `a7s(...)` calls into an ordered array, under
 * their simulation path (window.a7s).
 */
function spyEnv(): { env: Env; collected: () => CallRecord[] } {
  const calls: CallRecord[] = [];
  const spy = (event: string, payload?: A7sEventProps | A7sRevenuePayload) => {
    const args: unknown[] = [event];
    if (payload !== undefined) args.push(payload);
    calls.push(['window.a7s', ...args]);
  };
  const env: Env = {
    window: {
      // Pre-install spy so init's `window.a7s = window.a7s || ...`
      // keeps our function instead of replacing with the queue stub.
      a7s: Object.assign(spy, {
        q: [] as IArguments[],
      }),
    },
  };
  return { env, collected: () => calls };
}

describe('a7s destination -- step examples', () => {
  // Event examples only: init runs below, and command examples (consent)
  // need the collector setup runExamples gives them in conformance.test.ts
  const stepEntries = Object.entries(examples.step).filter(
    ([name, example]) => name !== 'init' && !('command' in example),
  );

  it('init', async () => {
    const { env, collected } = spyEnv();
    // Init test: start with a7s unset so loadVendor injects the script
    // and the init queue-stub assignment is exercised.
    env.window.a7s = undefined;

    const dest = jest.requireActual('../').default;

    await dest.init({
      id: 'a7s',
      config: initConfig,
      env,
      logger: noopLogger,
      collector: {} as Destination.Context['collector'],
    });

    // loadVendor injects into the page's document
    const scripts = Array.from(
      document.querySelectorAll<HTMLScriptElement>(
        'script[data-walkeros-vendor]',
      ),
    ).map((script) => [
      'script.appendChild',
      {
        src: script.src,
        site: script.dataset.site,
        urlPrivacy: script.dataset.urlPrivacy,
        referrerpolicy: script.getAttribute('referrerpolicy'),
      },
    ]);

    expect([...scripts, ...collected()]).toEqual(initOut);
  });

  // Validate A7s Analytics runtime constraints across all step example outputs:
  // - event name <= 64 characters and never 'visitor'
  // - pageview carries no second argument
  // - revenue carries { amount, currency, orderId? } only
  // - custom events carry at most 16 scalar properties with values <= 256 chars
  it('follows A7s Analytics runtime constraints in all examples', () => {
    const invalid = Object.entries(examples.step).flatMap(([name, example]) =>
      (example.out ?? []).flatMap((effect) => {
        const [callable, eventName, payload, ...extra] = effect;
        if (callable !== 'window.a7s') return [];
        if (
          typeof eventName !== 'string' ||
          eventName.length === 0 ||
          eventName.length > 64 ||
          eventName === 'visitor' ||
          extra.length > 0
        )
          return [name];

        if (eventName === 'pageview')
          return payload === undefined ? [] : [name];

        if (eventName === 'revenue') {
          if (!isObject(payload)) return [name];
          const { amount, currency, orderId, ...rest } = payload;
          const validAmount =
            typeof amount === 'number' &&
            Number.isFinite(amount) &&
            amount >= 0;
          const validCurrency =
            typeof currency === 'string' && /^[A-Z]{3}$/.test(currency);
          const validOrderId =
            orderId === undefined ||
            (typeof orderId === 'string' && orderId.trim().length > 0);
          return validAmount &&
            validCurrency &&
            validOrderId &&
            Object.keys(rest).length === 0
            ? []
            : [name];
        }

        if (payload === undefined) return [];
        if (!isObject(payload)) return [name];
        const entries = Object.entries(payload);
        const validProps =
          entries.length > 0 &&
          entries.length <= 16 &&
          entries.every(
            ([, value]) =>
              ['string', 'number', 'boolean'].includes(typeof value) &&
              [...`${value}`].length <= 256,
          );
        return validProps ? [] : [name];
      }),
    );
    expect(invalid).toEqual([]);
  });

  it.each(stepEntries)('%s', async (_name, rawExample) => {
    const example = rawExample as {
      in?: unknown;
      mapping?: unknown;
      out?: ReadonlyArray<CallRecord>;
    };

    const { env: spiedEnv, collected } = spyEnv();

    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    const event = example.in as WalkerOS.Event;
    const mapping = example.mapping as WalkerOSMapping.Rule | undefined;
    const [fallbackEntity = '', fallbackAction = ''] = (event.name ?? '').split(
      ' ',
    );
    const entity = event.entity ?? fallbackEntity;
    const action = event.action ?? fallbackAction;
    const mappingConfig = mapping
      ? { [entity]: { [action]: mapping } }
      : undefined;

    await elb('walker destination', {
      code: { ...dest, env: spiedEnv },
      config: { ...initConfig, mapping: mappingConfig },
    });
    await elb(event);

    const expected = (example.out ?? []) as ReadonlyArray<CallRecord>;
    const actual = collected();

    expect(actual).toEqual(expected);
  });
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
