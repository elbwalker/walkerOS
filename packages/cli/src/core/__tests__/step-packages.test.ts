import {
  applyStepPackages,
  resolveStepPackage,
  stepPackageResolver,
} from '../step-packages';
import { createMockLogger } from '@walkeros/core';
import type { Flow } from '@walkeros/core';

describe('applyStepPackages path precedence', () => {
  const logger = createMockLogger();

  it('keeps a local path when steps declare conflicting inline versions', () => {
    const flow: Flow = {
      destinations: {
        a: { package: '@walkeros/dest@1.0.0' },
        b: { package: '@walkeros/dest@2.0.0' },
      },
    };
    const packages: Record<string, Flow.BundlePackage> = {
      '@walkeros/dest': { path: './pkgs/dest' },
    };

    applyStepPackages(flow, packages, logger);

    expect(packages['@walkeros/dest']).toEqual({ path: './pkgs/dest' });
  });

  it('does not stamp an inline version onto a path entry', () => {
    const flow: Flow = {
      destinations: { a: { package: '@walkeros/dest@1.0.0' } },
    };
    const packages: Record<string, Flow.BundlePackage> = {
      '@walkeros/dest': { path: './pkgs/dest' },
    };

    applyStepPackages(flow, packages, logger);

    expect(packages['@walkeros/dest']).toEqual({ path: './pkgs/dest' });
  });

  it('still throws on conflicting inline versions without a bundle entry', () => {
    const flow: Flow = {
      destinations: {
        a: { package: '@walkeros/dest@1.0.0' },
        b: { package: '@walkeros/dest@2.0.0' },
      },
    };

    expect(() => applyStepPackages(flow, {}, logger)).toThrow(
      /Conflicting inline versions/,
    );
  });

  it.each<[string, string, Record<string, string>, Flow.BundlePackage[]]>([
    [
      './a@b@c',
      '.Ab@c',
      { a: '.Abc', b: '.Abc' },
      [{ path: './a@b@c' }, { path: '.Ab@c' }],
    ],
    [
      '.Ab@c',
      './a@b@c',
      { a: '.Abc', b: '.Ab@c' },
      [{ path: '.Ab@c' }, { path: './a@b@c' }],
    ],
    [
      '/x@y@z',
      'xy@z',
      { a: 'xy', b: 'xy' },
      [{ path: '/x@y@z' }, { version: 'z' }],
    ],
    [
      'xy@z',
      '/x@y@z',
      { a: 'xy', b: 'xy@z' },
      [{ version: 'z' }, { path: '/x@y@z' }],
    ],
  ])(
    'rewrites a step whose package is another step key in declaration order (%s, then %s)',
    (first, second, rewritten, entries) => {
      const flow: Flow = {
        destinations: { a: { package: first }, b: { package: second } },
      };
      const packages: Record<string, Flow.BundlePackage> = {};

      applyStepPackages(flow, packages, logger);

      expect({
        a: flow.destinations?.a?.package,
        b: flow.destinations?.b?.package,
      }).toEqual(rewritten);
      expect(Object.values(packages)).toEqual(entries);
    },
  );

  it('refuses an inline version over 100 characters, naming it by its length', () => {
    const flow: Flow = {
      destinations: {
        a: { package: `@walkeros/dest@${'1'.repeat(1000)}` },
        b: { package: '@walkeros/dest@2.0.0' },
      },
    };

    expect(() => applyStepPackages(flow, {}, logger)).toThrow(
      new Error('Invalid version (1000 characters) for @walkeros/dest'),
    );
  });

  it('still lets a version pin win over a disagreeing inline version', () => {
    const flow: Flow = {
      destinations: { a: { package: '@walkeros/dest@1.0.0' } },
    };
    const packages: Record<string, Flow.BundlePackage> = {
      '@walkeros/dest': { version: '2.0.0' },
    };

    applyStepPackages(flow, packages, logger);

    expect(packages['@walkeros/dest'].version).toBe('2.0.0');
  });

  it('still fills an unversioned bundle entry from the inline version', () => {
    const flow: Flow = {
      destinations: { a: { package: '@walkeros/dest@1.0.0' } },
    };
    const packages: Record<string, Flow.BundlePackage> = {
      '@walkeros/dest': {},
    };

    applyStepPackages(flow, packages, logger);

    expect(packages['@walkeros/dest'].version).toBe('1.0.0');
  });
});

function flowWith(overrides: Partial<Flow>): Flow {
  return { config: { platform: 'server' }, ...overrides };
}

describe('resolveStepPackage', () => {
  const logger = createMockLogger();

  it('returns the version pinned in config.bundle.packages', () => {
    const flow = flowWith({
      config: {
        platform: 'server',
        bundle: {
          packages: {
            '@walkeros/server-destination-gcp': { version: '4.4.0' },
          },
        },
      },
      destinations: {
        bigquery: { package: '@walkeros/server-destination-gcp', config: {} },
      },
    });
    const result = resolveStepPackage(flow, 'destination', 'bigquery', logger);
    expect(result.packageName).toBe('@walkeros/server-destination-gcp');
    expect(result.spec.version).toBe('4.4.0');
  });

  it('uses an inline step version when no bundle pin exists', () => {
    const flow = flowWith({
      destinations: {
        bigquery: {
          package: '@walkeros/server-destination-gcp@4.3.0',
          config: {},
        },
      },
    });
    const result = resolveStepPackage(flow, 'destination', 'bigquery', logger);
    expect(result.packageName).toBe('@walkeros/server-destination-gcp');
    expect(result.spec.version).toBe('4.3.0');
  });

  it('prefers the bundle pin over a disagreeing inline version', () => {
    const flow = flowWith({
      config: {
        platform: 'server',
        bundle: {
          packages: {
            '@walkeros/server-destination-gcp': { version: '4.4.0' },
          },
        },
      },
      destinations: {
        bigquery: {
          package: '@walkeros/server-destination-gcp@4.3.0',
          config: {},
        },
      },
    });
    const result = resolveStepPackage(flow, 'destination', 'bigquery', logger);
    expect(result.spec.version).toBe('4.4.0');
  });

  it('carries a path entry through', () => {
    const flow = flowWith({
      config: {
        platform: 'server',
        bundle: { packages: { 'my-dest': { path: './pkgs/my-dest' } } },
      },
      destinations: { d: { package: 'my-dest', config: {} } },
    });
    const result = resolveStepPackage(flow, 'destination', 'd', logger);
    expect(result.spec.path).toBe('./pkgs/my-dest');
  });

  it('does not mutate the input flow and rewrites the clone to bare names', () => {
    const flow = flowWith({
      destinations: {
        bigquery: {
          package: '@walkeros/server-destination-gcp@4.3.0',
          config: {},
        },
      },
    });
    const result = resolveStepPackage(flow, 'destination', 'bigquery', logger);
    expect(flow.destinations?.bigquery?.package).toBe(
      '@walkeros/server-destination-gcp@4.3.0',
    );
    expect(result.normalizedFlow.destinations?.bigquery?.package).toBe(
      '@walkeros/server-destination-gcp',
    );
  });

  it('surfaces overrides from config.bundle.overrides', () => {
    const flow = flowWith({
      config: {
        platform: 'server',
        bundle: { overrides: { '@amplitude/analytics-types': '2.11.1' } },
      },
      destinations: {
        d: { package: '@walkeros/web-destination-api', config: {} },
      },
    });
    const result = resolveStepPackage(flow, 'destination', 'd', logger);
    expect(result.overrides).toEqual({
      '@amplitude/analytics-types': '2.11.1',
    });
  });

  it('throws when the step does not exist', () => {
    expect(() =>
      resolveStepPackage(flowWith({}), 'destination', 'missing', logger),
    ).toThrow(/missing/);
  });

  it('throws when the step has inline code instead of a package', () => {
    const flow = flowWith({
      destinations: { d: { code: { push: '$code:() => {}' }, config: {} } },
    });
    expect(() => resolveStepPackage(flow, 'destination', 'd', logger)).toThrow(
      /package/,
    );
  });
});

describe('stepPackageResolver', () => {
  it('throws the one normalization error object from every step', () => {
    const resolve = stepPackageResolver(
      flowWith({
        destinations: {
          a: { package: '__proto__@1.2.3' },
          b: { package: '@walkeros/x' },
        },
      }),
      createMockLogger(),
    );
    const thrown = (id: string): unknown => {
      try {
        resolve('destination', id);
      } catch (error) {
        return error;
      }
      return undefined;
    };
    const first = thrown('a');
    expect(first).toBeInstanceOf(Error);
    expect(thrown('b')).toBe(first);
  });
});

describe('resolveStepPackage package names as object keys', () => {
  const logger = createMockLogger();

  afterEach(() => {
    Reflect.deleteProperty(Object.prototype, 'version');
    Reflect.deleteProperty(Object, 'version');
  });

  it('refuses a step package name that is not an npm name', () => {
    const flow = flowWith({
      destinations: { d: { package: '__proto__@1.2.3' } },
    });
    expect(() => resolveStepPackage(flow, 'destination', 'd', logger)).toThrow(
      'Invalid package name "__proto__@1.2.3"',
    );
    expect('version' in {}).toBe(false);
  });

  it('resolves a name shared with an Object member to its own spec', () => {
    const flow = flowWith({
      destinations: { d: { package: 'constructor@1.2.3' } },
    });
    const result = resolveStepPackage(flow, 'destination', 'd', logger);
    expect(result.spec).toEqual({ version: '1.2.3' });
    expect('version' in Object).toBe(false);
  });

  it('gives a later unversioned step no version after a refused name', () => {
    const refused = flowWith({
      destinations: { d: { package: '__proto__@1.2.3' } },
    });
    expect(() =>
      resolveStepPackage(refused, 'destination', 'd', logger),
    ).toThrow();
    const flow = flowWith({ destinations: { d: { package: '@walkeros/x' } } });
    const result = resolveStepPackage(flow, 'destination', 'd', logger);
    expect(result.spec.version).toBeUndefined();
  });
});

describe('resolveStepPackage label and kind', () => {
  const logger = createMockLogger();

  it.each<
    [
      string,
      Flow,
      'transformer' | 'destination',
      string,
      string,
      Flow.BundlePackage,
    ]
  >([
    [
      "a step's own local path",
      flowWith({ destinations: { d: { package: './pkgs/x' } } }),
      'destination',
      'd',
      './pkgs/x',
      { path: './pkgs/x' },
    ],
    [
      'a bundle-pinned path',
      flowWith({
        config: {
          platform: 'server',
          bundle: { packages: { 'my-dest': { path: './pkgs/my-dest' } } },
        },
        destinations: { d: { package: 'my-dest' } },
      }),
      'destination',
      'd',
      'my-dest',
      { path: './pkgs/my-dest' },
    ],
    [
      'an inline version',
      flowWith({ destinations: { d: { package: '@walkeros/x@1.2.3' } } }),
      'destination',
      'd',
      '@walkeros/x',
      { version: '1.2.3' },
    ],
    [
      'a transformer step',
      flowWith({
        transformers: { t: { package: '@walkeros/transformer-ga4' } },
      }),
      'transformer',
      't',
      '@walkeros/transformer-ga4',
      {},
    ],
  ])('labels %s', (_case, flow, kind, id, label, spec) => {
    const result = resolveStepPackage(flow, kind, id, logger);
    expect(result.label).toBe(label);
    expect(result.spec).toEqual(spec);
  });
});
