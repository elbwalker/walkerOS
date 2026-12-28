/**
 * Lean-path behaviour of the build-time feature flags. A CDN bundle defines a
 * flag false and the bundler folds the feature out; here the same guards are
 * driven at runtime by setting the global, which is what an undefined flag
 * reads. Flags absent (the default) are covered by every other suite.
 */
import { Level } from '@walkeros/core';
import type {
  BuildFlag,
  Collector,
  Destination,
  Logger,
  Source,
  Store,
  WalkerOS,
} from '@walkeros/core';
import { startFlow } from '..';

const FLAGS: BuildFlag[] = [
  '__WALKEROS_OBSERVE__',
  '__WALKEROS_SHAPES__',
  '__WALKEROS_STORES__',
  '__WALKEROS_STATE__',
  '__WALKEROS_VALIDATE__',
];

function setFlag(flag: BuildFlag, value: boolean | undefined): void {
  globalThis[flag] = value;
}

/**
 * Capture ERROR-level messages via an injected logger handler: a lean build
 * ignoring configured features is a config value without effect (ERROR).
 */
function errorCapture(): { errors: string[]; logger: Logger.Config } {
  const errors: string[] = [];
  const handler: Logger.Handler = (level, message) => {
    if (level === Level.ERROR) errors.push(message);
  };
  return { errors, logger: { level: 'ERROR', handler } };
}

/** A destination that records the events it receives. */
function spy(events: WalkerOS.Event[], type = 'spy'): Destination.Instance {
  return {
    type,
    config: {},
    push: async (event: WalkerOS.Event) => {
      events.push(event);
    },
  };
}

afterEach(() => {
  for (const flag of FLAGS) setFlag(flag, undefined);
});

describe('__WALKEROS_OBSERVE__ and __WALKEROS_SHAPES__', () => {
  const url = 'https://ingest.example.com';
  const token = 'token-example';
  const usage = { url, token };
  const shape = { url, token, consent: { analytics: true } };
  const noUsage = 'observe: not in this build, config ignored';
  const noShape = 'observe.shape: not in this build, config ignored';

  it.each<[Collector.Observe, boolean, boolean, string[]]>([
    [{ shape }, false, true, []],
    [{ shape, usage }, false, true, [noUsage]],
    [{ shape, preview: usage }, false, true, [noUsage]],
    [{ usage }, false, true, [noUsage]],
    [{ shape, usage }, true, false, [noShape]],
    [{ usage }, true, false, []],
    [{ shape }, false, false, [noUsage]],
  ])(
    'names what is not in the build of %j, usage %s and shapes %s',
    async (observe, hasUsage, hasShapes, expected) => {
      setFlag('__WALKEROS_OBSERVE__', hasUsage);
      setFlag('__WALKEROS_SHAPES__', hasShapes);
      Object.defineProperty(globalThis, 'fetch', {
        configurable: true,
        value: async () => ({ ok: true, status: 200 }),
      });
      const { errors, logger } = errorCapture();

      const { collector } = await startFlow({ logger, observe });
      await collector.command('shutdown');
      Reflect.deleteProperty(globalThis, 'fetch');

      expect(errors).toEqual(expected);
    },
  );
});

describe('__WALKEROS_STORES__ false', () => {
  it('skips declared stores with an ERROR and keeps the default __cache', async () => {
    setFlag('__WALKEROS_STORES__', false);
    const { errors, logger } = errorCapture();
    const storeCode: Store.Init = () => {
      throw new Error('a declared store must not initialize');
    };

    const { collector, elb } = await startFlow({
      logger,
      stores: { kv: { code: storeCode } },
    });

    expect(Object.keys(collector.stores)).toEqual(['__cache']);
    expect(errors).toContain('stores: not in this build, config ignored');

    await elb('walker shutdown');
    expect(collector.hasShutdown).toBe(true);
  });

  it('serves a destination cache from the default __cache', async () => {
    setFlag('__WALKEROS_STORES__', false);
    const events: WalkerOS.Event[] = [];

    const { elb } = await startFlow({
      destinations: {
        spy: {
          code: spy(events),
          cache: { rules: [{ key: ['event.name'], ttl: 60 }] },
        },
      },
    });

    await elb({ name: 'page view', data: {} });
    await elb({ name: 'page view', data: {} });

    expect(events).toHaveLength(1);
  });

  it('serves declarative state from the default __cache', async () => {
    setFlag('__WALKEROS_STORES__', false);
    const read: WalkerOS.Event[] = [];

    const { elb } = await startFlow({
      destinations: {
        seeder: {
          code: spy([], 'seeder'),
          state: {
            mode: 'set',
            key: 'event.user.id',
            value: 'event.data.token',
          },
        },
        reader: {
          code: spy(read, 'reader'),
          state: {
            mode: 'get',
            key: 'event.user.id',
            value: 'event.data.fetched',
          },
        },
      },
    });

    await elb({ name: 'page view', user: { id: 'u1' }, data: { token: 'D1' } });
    await elb({ name: 'page view', user: { id: 'u1' }, data: {} });

    expect(read.map((event) => event.data?.fetched)).toContain('D1');
  });
});

describe('__WALKEROS_STATE__ false', () => {
  it('ignores step state and logs an ERROR once per step that carries it', async () => {
    setFlag('__WALKEROS_STATE__', false);
    const { errors, logger } = errorCapture();
    const read: WalkerOS.Event[] = [];
    const sourceCode: Source.Init<
      Source.Types<unknown, unknown, Collector.PushFn>
    > = async (context) => ({
      type: 'seeder',
      config: context.config,
      push: context.env.push,
    });

    const { collector, elb } = await startFlow({
      logger,
      sources: {
        seeder: {
          code: sourceCode,
          config: {
            state: { mode: 'set', key: 'event.user.id', value: 'event.data.a' },
          },
        },
      },
      transformers: {
        stasher: {
          state: { mode: 'set', key: 'event.user.id', value: 'event.data.b' },
        },
      },
      destinations: {
        reader: {
          before: ['stasher'],
          code: spy(read, 'reader'),
          state: {
            mode: 'get',
            key: 'event.user.id',
            value: 'event.data.fetched',
          },
        },
      },
    });

    await elb({ name: 'page view', user: { id: 'u1' }, data: { a: 1, b: 2 } });
    await collector.push({ name: 'page view', user: { id: 'u1' }, data: {} });

    expect(read).toHaveLength(2);
    expect(read.every((event) => event.data?.fetched === undefined)).toBe(true);
    expect(errors).toEqual(
      expect.arrayContaining([
        'state: not in this build, source.seeder state ignored',
        'state: not in this build, transformer.stasher state ignored',
        'state: not in this build, destination.reader state ignored',
      ]),
    );
  });

  it('logs an ERROR for a runtime destination that carries state', async () => {
    setFlag('__WALKEROS_STATE__', false);
    const { errors, logger } = errorCapture();

    const { elb } = await startFlow({ logger });
    await elb('walker destination', {
      code: spy([], 'late'),
      config: { id: 'late' },
      state: { mode: 'set', key: 'event.user.id', value: 'event.data.x' },
    });

    expect(errors).toContain(
      'state: not in this build, destination.late state ignored',
    );
  });
});

describe('__WALKEROS_VALIDATE__ false', () => {
  const invalid = {
    code: async () => ({ type: 'pass', config: {}, push: () => undefined }),
    unknownKey: true,
  };

  it('registers a transformer entry without runtime validation', async () => {
    setFlag('__WALKEROS_VALIDATE__', false);
    const { errors, logger } = errorCapture();

    const { collector } = await startFlow({
      logger,
      transformers: { bad: invalid },
    });

    expect(collector.transformers.bad).toBeDefined();
    expect(errors).toEqual([]);
  });

  it('flag absent: the same entry is validated and skipped', async () => {
    const { errors, logger } = errorCapture();

    const { collector } = await startFlow({
      logger,
      transformers: { bad: invalid },
    });

    expect(collector.transformers.bad).toBeUndefined();
    expect(errors[0]).toMatch(/^Transformer bad invalid \(UNKNOWN_KEY\)/);
  });
});
