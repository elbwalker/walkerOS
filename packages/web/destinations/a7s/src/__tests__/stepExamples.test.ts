import type {
  Destination,
  WalkerOS,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import { createLogger } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { examples } from '../dev';
import type { Env } from '../types';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';

type CallRecord = [string, ...unknown[]];

const initOwn = applyExample(examples.step.init);
const initConfig = { ...initOwn.config, settings: initOwn.settings };

const noopLogger = createLogger();

/**
 * Spy: captures push-side `a7s(...)` calls into an ordered array, under
 * their simulation path (window.a7s).
 */
function spyEnv(): { env: Env; collected: () => CallRecord[] } {
  const calls: CallRecord[] = [];
  const spy = (event: string, props?: WalkerOS.AnyObject) => {
    const args: unknown[] = [event];
    if (props !== undefined) args.push(props);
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

    expect(scripts).toEqual([
      [
        'script.appendChild',
        {
          src: 'https://a7s.ai/js/a7s-privacy.js',
          site: 'site_example123',
          urlPrivacy: 'standard',
          referrerpolicy: 'no-referrer',
        },
      ],
    ]);
    expect(collected()).toEqual(examples.step.init.out);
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
