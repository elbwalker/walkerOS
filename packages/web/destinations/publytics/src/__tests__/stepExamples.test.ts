import type {
  Destination,
  WalkerOS,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import { createLogger, isObject } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { examples } from '../dev';
import type { Env } from '../types';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';

type CallRecord = [string, ...unknown[]];

const initOwn = applyExample(examples.step.init);
const initConfig = { ...initOwn.config, settings: initOwn.settings };

const noopLogger = createLogger();

/**
 * Spy: captures push-side `publytics(...)` calls into an ordered array, under
 * their simulation path (window.publytics).
 */
function spyEnv(): { env: Env; collected: () => CallRecord[] } {
  const calls: CallRecord[] = [];
  const spy = (
    event: string,
    options?: { props?: Record<string, unknown> },
  ) => {
    const args: unknown[] = [event];
    if (options !== undefined) args.push(options);
    calls.push(['window.publytics', ...args]);
  };
  const env: Env = {
    window: {
      // Pre-install spy so init's `window.publytics = window.publytics || ...`
      // keeps our function instead of replacing with the queue stub.
      publytics: Object.assign(spy, {
        q: [] as IArguments[],
      }),
    },
  };
  return { env, collected: () => calls };
}

describe('publytics destination -- step examples', () => {
  // Event examples only: init runs below, and command examples (consent)
  // need the collector setup runExamples gives them in conformance.test.ts
  const stepEntries = Object.entries(examples.step).filter(
    ([name, example]) => name !== 'init' && !('command' in example),
  );

  it('init', async () => {
    const { env, collected } = spyEnv();
    // Init test: start with publytics unset so addScript's appendChild
    // fires and the init queue-stub assignment is exercised. The push
    // spy isn't needed here.
    env.window.publytics = undefined;

    const dest = jest.requireActual('../').default;

    await dest.init({
      id: 'publytics',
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
      { src: script.src, domain: script.dataset.domain },
    ]);

    expect(scripts).toEqual([
      [
        'script.appendChild',
        {
          src: 'https://api.publytics.net/js/script.manual.min.js',
          domain: 'example.com/AbC123',
        },
      ],
    ]);
    expect(collected()).toEqual(examples.step.init.out);
  });

  // Publytics keeps only scalar props whose keys are letters, digits or
  // underscores and are not one of its own fields; it drops every other prop
  it('sends only props Publytics keeps', () => {
    const reserved = ['name', 'hostname', 'pathname', 'referrer', 'timestamp'];
    const invalid = Object.entries(examples.step).flatMap(([name, example]) =>
      (example.out ?? []).flatMap(([callable, , options]) => {
        if (callable !== 'window.publytics' || !isObject(options)) return [];
        const { props, ...rest } = options;
        const keptProps =
          props === undefined ||
          (isObject(props) &&
            Object.entries(props).every(
              ([key, value]) =>
                /^[0-9a-zA-Z_]+$/.test(key) &&
                !reserved.includes(key) &&
                ['string', 'number', 'boolean'].includes(typeof value),
            ));
        return keptProps && Object.keys(rest).length === 0 ? [] : [name];
      }),
    );
    expect(invalid).toEqual([]);
  });

  it.each(stepEntries)('%s', async (name, rawExample) => {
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
    const mappingConfig = mapping
      ? { [event.entity]: { [event.action]: mapping } }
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
