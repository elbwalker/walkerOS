// walkerOS/packages/cli/src/commands/validate/validators/__tests__/flow.test.ts

import { afterEach, beforeEach, describe, it, expect } from '@jest/globals';
import { validate } from '../../../commands/validate/index.js';
import { validateFlow } from '../../../commands/validate/validators/flow.js';
import { VALIDATE_CODES } from '../../../commands/validate/types.js';
import type * as StepPackages from '../../../core/step-packages.js';
import { stepPackageResolver } from '../../../core/step-packages.js';

// The real resolver, wrapped so a test can read what validate resolved.
jest.mock('../../../core/step-packages.js', () => {
  const actual = jest.requireActual<typeof StepPackages>(
    '../../../core/step-packages.js',
  );
  return {
    ...actual,
    stepPackageResolver: jest.fn(actual.stepPackageResolver),
  };
});
const mockResolver = jest.mocked(stepPackageResolver);

describe('validateFlow', () => {
  it('passes valid flow configuration', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: { platform: 'web' },
          sources: {
            browser: {
              package: '@walkeros/web-source-browser',
            },
          },
          destinations: {
            gtag: {
              package: '@walkeros/web-destination-gtag',
            },
          },
        },
      },
    });

    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it.each([
    ['walker-os', false],
    ['walkerOS', true],
  ])('windowCollector %s is valid: %s', (windowCollector, valid) => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: { config: { platform: 'web', settings: { windowCollector } } },
      },
    });

    expect(result.valid).toBe(valid);
    const finding = {
      path: 'flows.default.config.settings.windowCollector',
      code: 'SCHEMA_VALIDATION',
    };
    if (valid) {
      expect(result.errors).toHaveLength(0);
    } else {
      expect(result.errors).toContainEqual(expect.objectContaining(finding));
    }
  });

  it('reports a $var windowCollector that resolves to no identifier', () => {
    const result = validateFlow({
      version: 4,
      variables: { collectorName: 'walker-os' },
      flows: {
        default: {
          config: {
            platform: 'web',
            settings: { windowCollector: '$var.collectorName' },
          },
        },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        path: 'flows.default.config.settings.windowCollector',
        code: 'SCHEMA_VALIDATION',
        message: expect.stringContaining('resolved to "walker-os"'),
      }),
    );
  });

  it('leaves a $env windowCollector to the build', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: {
            platform: 'web',
            settings: { windowCollector: '$env.COLLECTOR_GLOBAL' },
          },
        },
      },
    });

    expect(result.valid).toBe(true);
    expect(result.details.deferred).toContainEqual({
      path: 'flows.default.config.settings.windowCollector',
      reference: '$env.COLLECTOR_GLOBAL',
    });
  });

  it('fails when version is missing', () => {
    const result = validateFlow({
      flows: {
        default: {
          config: { platform: 'web' },
        },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    // Core produces a schema validation error (path may be 'root' for union types)
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: 'SCHEMA_VALIDATION',
      }),
    );
  });

  it('fails when flows object is empty', () => {
    const result = validateFlow({
      version: 4,
      flows: {},
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: 'EMPTY_FLOWS',
      }),
    );
  });

  it('extracts flow names in details', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        production: {
          config: { platform: 'web' },
        },
        staging: {
          config: { platform: 'web' },
        },
      },
    });

    expect(result.details.flowNames).toEqual(['production', 'staging']);
    expect(result.details.flowCount).toBe(2);
  });

  it('validates specific flow when flow option provided', () => {
    const result = validateFlow(
      {
        version: 4,
        flows: {
          production: {
            config: { platform: 'web' },
            sources: { browser: { package: '@walkeros/web-source-browser' } },
          },
          staging: {
            config: { platform: 'web' },
          },
        },
      },
      { flow: 'production' },
    );

    expect(result.valid).toBe(true);
    expect(result.details.scope).toMatchObject({ flows: ['production'] });
  });

  it('fails when specified flow does not exist', () => {
    const result = validateFlow(
      {
        version: 4,
        flows: {
          production: {
            config: { platform: 'web' },
          },
        },
      },
      { flow: 'staging' },
    );

    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: 'FLOW_NOT_FOUND',
        message: expect.stringContaining('staging'),
      }),
    );
  });

  it('maps core schema errors to CLI ValidationError shape', () => {
    // Missing version triggers core schema errors
    const result = validateFlow({
      flows: { default: { config: { platform: 'web' } } },
    });

    expect(result.valid).toBe(false);
    expect(result.type).toBe('flow');
    for (const error of result.errors) {
      expect(error).toHaveProperty('path');
      expect(error).toHaveProperty('message');
      expect(typeof error.path).toBe('string');
      expect(typeof error.message).toBe('string');
    }
  });

  it('errors for dangling $var. references (the bundle fails to resolve them)', () => {
    const result = validateFlow({
      version: 4,
      variables: { gaId: 'G-XXX' },
      flows: {
        default: {
          config: { platform: 'web' },
          destinations: {
            ga4: {
              package: '@walkeros/web-destination-gtag',
              config: { settings: { id: '$var.nonExistent' } },
            },
          },
        },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        path: 'flows.default',
        code: 'UNRESOLVED_REFERENCE',
      }),
    );
    expect(
      result.warnings.some((w) => w.message.includes('$var.nonExistent')),
    ).toBe(true);
  });

  it('errors for dangling $store. references (the bundle preflight rejects them)', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: { platform: 'server' },
          stores: { files: { package: '@walkeros/server-store-fs' } },
          transformers: {
            t: {
              package: '@walkeros/transformer-redact',
              env: { store: '$store.bogus' },
            },
          },
        },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        path: 'flows.default',
        code: 'STORE_REFERENCE_NOT_FOUND',
      }),
    );
    expect(
      result.warnings.some((w) => w.message.includes('$store.bogus')),
    ).toBe(true);
  });

  it('rejects a transformer consent that does nothing there (E20, MAPPING_NO_OP)', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: { platform: 'web' },
          transformers: {
            shaped: {
              mapping: {
                consent: { marketing: true },
                policy: { 'user.id': { value: 'anonymous' } },
              },
            },
          },
        },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      {
        path: 'flows.default.transformers.shaped',
        message:
          "`mapping.consent` does nothing at the transformer position; only `policy` and a rule's `condition`, `policy`, `name` and `ignore` apply.",
        code: 'MAPPING_NO_OP',
      },
    ]);
  });

  it('warns on colon-instead-of-dot typos ($store:NAME)', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: { platform: 'server' },
          stores: { files: { package: '@walkeros/server-store-fs' } },
          transformers: {
            t: {
              package: '@walkeros/transformer-redact',
              env: { store: '$store:files' },
            },
          },
        },
      },
    });

    expect(result.valid).toBe(true);
    const warning = result.warnings.find((w) =>
      w.message.includes('$store:files'),
    );
    expect(warning).toBeDefined();
    if (!warning) throw new Error('warning expected');
    expect(warning.message).toMatch(/\$store\.files/);
  });

  it('warns on malformed $env.NAME=default syntax', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: { platform: 'server' },
          destinations: {
            api: {
              package: '@walkeros/server-destination-api',
              config: { settings: { url: '$env.API_URL=fallback' } },
            },
          },
        },
      },
    });

    expect(result.valid).toBe(true);
    expect(
      result.warnings.some((w) => /\$env\.API_URL=fallback/.test(w.message)),
    ).toBe(true);
  });

  it('errors for unknown $flow. references (the bundle fails to resolve them), and still warns', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        web: {
          config: {
            platform: 'web',
            settings: { backend: '$flow.serverr.url' },
          },
        },
        server: { config: { platform: 'server', url: 'https://api.test' } },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        path: 'flows.web',
        code: 'UNRESOLVED_REFERENCE',
      }),
    );
    expect(result.warnings.some((w) => /\$flow\.serverr/.test(w.message))).toBe(
      true,
    );
  });

  it('errors for a $flow.X.url whose target has no url, as the bundle does', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        server: { config: { platform: 'server' } }, // no url
        web: {
          config: { platform: 'web' },
          destinations: {
            api: {
              package: '@walkeros/web-destination-api',
              config: { settings: { url: '$flow.server.url' } },
            },
          },
        },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        path: 'flows.web',
        code: 'UNRESOLVED_REFERENCE',
      }),
    );
  });

  it('errors on cyclic $flow references', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        a: {
          config: { platform: 'web', settings: { x: '$flow.b.settings.y' } },
        },
        b: {
          config: {
            platform: 'server',
            settings: { y: '$flow.a.settings.x' },
          },
        },
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === 'FLOW_CYCLE')).toBe(true);
  });

  it('a step reading its own flow config is a FLOW_CYCLE, as the resolver throws', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        a: {
          config: { platform: 'server', url: 'https://a.test' },
          destinations: {
            api: {
              package: '@walkeros/server-destination-api',
              config: { settings: { url: '$flow.a.url' } },
            },
          },
        },
      },
    });

    expect(result.errors).toContainEqual(
      expect.objectContaining({ path: 'flows.a', code: 'FLOW_CYCLE' }),
    );
  });

  it('a $var cycle is VAR_CYCLE', () => {
    const result = validateFlow({
      version: 4,
      variables: { a: '$var.b', b: '$var.a' },
      flows: {
        default: {
          config: { platform: 'web', settings: { x: '$var.a' } },
        },
      },
    });

    expect(result.errors).toContainEqual(
      expect.objectContaining({ path: 'flows.default', code: 'VAR_CYCLE' }),
    );
  });

  it('does not warn for valid $var. references', () => {
    const result = validateFlow({
      version: 4,
      variables: { gaId: 'G-XXX' },
      flows: {
        default: {
          config: { platform: 'web' },
          destinations: {
            ga4: {
              config: { settings: { id: '$var.gaId' } },
            },
          },
        },
      },
    });

    expect(
      result.warnings.filter((w) => w.message.includes('$var.')),
    ).toHaveLength(0);
  });

  it('validates a realistic production config with context extraction', () => {
    const result = validateFlow({
      version: 4,
      variables: { gaId: 'G-12345', debug: false },
      flows: {
        production: {
          config: {
            platform: 'web',
            bundle: {
              packages: {
                '@walkeros/web-source-browser': { version: '1.0.0' },
                '@walkeros/web-destination-gtag': {},
              },
            },
          },
          sources: {
            browser: { package: '@walkeros/web-source-browser' },
          },
          destinations: {
            gtag: {
              package: '@walkeros/web-destination-gtag',
              config: { settings: { id: '$var.gaId' } },
            },
          },
        },
      },
    });

    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.details.flowCount).toBe(1);
    expect(result.details.flowNames).toEqual(['production']);
    // Package without version gets a warning
    expect(
      result.warnings.some((w) =>
        w.path.includes('@walkeros/web-destination-gtag'),
      ),
    ).toBe(true);
    // Core context is exposed in details
    expect(result.details.context).toBeDefined();
    const ctx = result.details.context as Record<string, unknown>;
    expect((ctx.variables as Record<string, unknown>)?.gaId).toBe('G-12345');
    expect((ctx.stepNames as Record<string, string[]>)?.sources).toContain(
      'browser',
    );
    expect((ctx.stepNames as Record<string, string[]>)?.destinations).toContain(
      'gtag',
    );
    expect(ctx.platform).toBe('web');
  });

  it('warns about packages without version', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: {
            platform: 'web',
            bundle: {
              packages: {
                '@walkeros/collector': {},
              },
            },
          },
        },
      },
    });

    expect(result.warnings).toContainEqual(
      expect.objectContaining({
        path: 'flows.default.config.bundle.packages.@walkeros/collector',
        suggestion: expect.stringContaining('version'),
      }),
    );
  });

  // --- Deep validation (cross-step example checks) ---

  describe('deep validation (cross-step examples)', () => {
    const baseSetup = (overrides: Record<string, unknown> = {}) => ({
      version: 4,
      flows: {
        default: {
          config: { platform: 'web' },
          ...overrides,
        },
      },
    });

    it('passes when connected steps have compatible examples', () => {
      const result = validateFlow(
        baseSetup({
          sources: {
            browser: {
              package: '@walkeros/web-source-browser',
              next: 'enrich',
              examples: {
                pageview: {
                  in: { url: 'https://example.com' },
                  out: {
                    name: 'page view',
                    data: { title: 'Home' },
                    entity: 'page',
                    action: 'view',
                  },
                },
              },
            },
          },
          transformers: {
            enrich: {
              package: '@walkeros/transformer-enricher',
              examples: {
                pageview: {
                  in: {
                    name: 'page view',
                    data: { title: 'Home' },
                    entity: 'page',
                    action: 'view',
                  },
                  out: {
                    name: 'page view',
                    data: { title: 'Home', enriched: true },
                    entity: 'page',
                    action: 'view',
                  },
                },
              },
            },
          },
        }),
      );

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
      expect(result.details.connectionsChecked).toBe(1);
      expect(result.warnings).not.toContainEqual(
        expect.objectContaining({
          message: 'Cannot check compatibility: missing out or in examples',
        }),
      );
    });

    it('warns instead of erroring when the next step has only command examples', () => {
      const result = validateFlow(
        baseSetup({
          sources: {
            browser: {
              package: '@walkeros/web-source-browser',
              next: 'enrich',
              examples: {
                pageview: {
                  in: { url: 'https://example.com' },
                  out: { name: 'page view', data: { title: 'Home' } },
                },
              },
            },
          },
          transformers: {
            enrich: {
              package: '@walkeros/transformer-enricher',
              examples: {
                grant: {
                  command: 'consent',
                  in: { marketing: true },
                },
              },
            },
          },
        }),
      );

      expect(result.errors).toHaveLength(0);
      expect(result.warnings).toContainEqual(
        expect.objectContaining({
          message: 'Cannot check compatibility: missing out or in examples',
        }),
      );
    });

    it('fails when an object out is incompatible with the next in', () => {
      const result = validateFlow(
        baseSetup({
          sources: {
            browser: {
              package: '@walkeros/web-source-browser',
              next: 'enrich',
              examples: {
                pageview: {
                  in: { url: 'https://example.com' },
                  out: { url: 'https://example.com', referrer: '' },
                },
              },
            },
          },
          transformers: {
            enrich: {
              package: '@walkeros/transformer-enricher',
              examples: {
                pageview: {
                  in: {
                    name: 'page view',
                    data: { title: 'Home' },
                    entity: 'page',
                    action: 'view',
                  },
                },
              },
            },
          },
        }),
      );

      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.objectContaining({
          code: 'INCOMPATIBLE_EXAMPLES',
        }),
      );
    });

    it('fails when connected steps have incompatible examples', () => {
      const result = validateFlow(
        baseSetup({
          sources: {
            browser: {
              package: '@walkeros/web-source-browser',
              next: 'enrich',
              examples: {
                pageview: {
                  in: { url: 'https://example.com' },
                  out: ['event', 'page_view', { page_title: 'Home' }],
                },
              },
            },
          },
          transformers: {
            enrich: {
              package: '@walkeros/transformer-enricher',
              examples: {
                pageview: {
                  in: {
                    name: 'page view',
                    data: { title: 'Home' },
                    entity: 'page',
                    action: 'view',
                  },
                  out: {
                    name: 'page view',
                    data: { title: 'Home' },
                  },
                },
              },
            },
          },
        }),
      );

      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.objectContaining({
          code: 'INCOMPATIBLE_EXAMPLES',
        }),
      );
    });

    it('does not warn when steps have no examples', () => {
      const result = validateFlow(
        baseSetup({
          sources: {
            browser: {
              package: '@walkeros/web-source-browser',
            },
          },
          destinations: {
            gtag: {
              package: '@walkeros/web-destination-gtag',
            },
          },
        }),
      );

      expect(result.valid).toBe(true);
      expect(result.warnings).not.toContainEqual(
        expect.objectContaining({
          message: 'Step has no examples',
        }),
      );
    });

    it('handles transformer chains', () => {
      const result = validateFlow(
        baseSetup({
          transformers: {
            enrich: {
              package: '@walkeros/transformer-enricher',
              next: 'fingerprint',
              examples: {
                event: {
                  in: { name: 'page view', data: {} },
                  out: { name: 'page view', data: { enriched: true } },
                },
              },
            },
            fingerprint: {
              package: '@walkeros/transformer-fingerprint',
              examples: {
                event: {
                  in: { name: 'page view', data: { enriched: true } },
                  out: { name: 'page view', data: { enriched: true } },
                },
              },
            },
          },
        }),
      );

      expect(result.valid).toBe(true);
      expect(result.details.connectionsChecked).toBe(1);
    });

    it('handles destination.before connections', () => {
      const result = validateFlow(
        baseSetup({
          transformers: {
            format: {
              package: '@walkeros/transformer-formatter',
              examples: {
                event: {
                  in: { name: 'page view', data: { title: 'Home' } },
                  out: { name: 'page view', data: { title: 'Home' } },
                },
              },
            },
          },
          destinations: {
            gtag: {
              package: '@walkeros/web-destination-gtag',
              before: 'format',
              examples: {
                pageview: {
                  in: { name: 'page view', data: { title: 'Home' } },
                  out: ['event', 'page_view', { page_title: 'Home' }],
                },
              },
            },
          },
        }),
      );

      expect(result.valid).toBe(true);
      expect(result.details.connectionsChecked).toBe(1);
    });

    it('runs deep checks for specific flow when --flow provided', () => {
      const result = validateFlow(
        {
          version: 4,
          flows: {
            web: {
              config: { platform: 'web' },
              destinations: {
                gtag: {
                  package: '@walkeros/web-destination-gtag',
                  examples: {
                    pageview: {
                      in: { name: 'page view' },
                      out: ['event', 'page_view'],
                    },
                  },
                },
              },
            },
            server: { config: { platform: 'server' } },
          },
        },
        { flow: 'web' },
      );

      expect(result.valid).toBe(true);
    });
  });

  describe('contract binding through validate steps', () => {
    const contracts = {
      default: {
        events: {
          order: {
            complete: {
              type: 'object',
              properties: {
                data: {
                  type: 'object',
                  required: ['value'],
                  properties: { value: { type: 'number' } },
                },
              },
            },
          },
        },
      },
      server: {
        extend: 'default',
        schema: {
          type: 'object',
          required: ['user'],
          properties: {
            user: { type: 'object', required: ['hash'] },
          },
        },
      },
    };

    const withHash = {
      name: 'order complete',
      entity: 'order',
      action: 'complete',
      data: { value: 9.99 },
      user: { hash: 'h1' },
      source: { type: 'express' },
    };
    const withoutHash = {
      name: 'order complete',
      entity: 'order',
      action: 'complete',
      data: { value: 9.99 },
      user: {},
      source: { type: 'express' },
    };
    const markValid = (
      event: typeof withHash | typeof withoutHash,
      valid: boolean,
    ) => ({ ...event, source: { ...event.source, valid } });

    const metaWithoutHash = {
      package: '@walkeros/server-destination-meta',
      examples: {
        order: { in: withoutHash, out: [['sendServer', 'x']] },
      },
    };

    function config(opts: {
      webExampleWithoutHash?: boolean;
      metaExampleWithoutHash?: boolean;
      noValidateStep?: boolean;
      mode?: 'strict' | 'pass';
      validateExample?: { in: unknown; out: unknown; settings?: unknown };
      contractSetting?: unknown;
    }) {
      const contractSetting: unknown = opts.contractSetting ?? [
        '$contract.server',
      ];
      const validate = {
        package: '@walkeros/transformer-validate',
        config: {
          settings: {
            contract: contractSetting,
            ...(opts.mode ? { mode: opts.mode } : {}),
          },
        },
        ...(opts.validateExample
          ? { examples: { example: opts.validateExample } }
          : {}),
      };
      return {
        version: 4,
        contract: contracts,
        flows: {
          web: {
            config: { platform: 'web' },
            destinations: opts.webExampleWithoutHash
              ? {
                  api: {
                    package: '@walkeros/web-destination-api',
                    examples: {
                      order: { in: withoutHash, out: [['sendWeb', 'x']] },
                    },
                  },
                }
              : {},
          },
          server: {
            config: { platform: 'server' },
            transformers: opts.noValidateStep ? {} : { validate },
            destinations: opts.metaExampleWithoutHash
              ? { meta: metaWithoutHash }
              : {},
          },
        },
      };
    }

    const violations = (result: ReturnType<typeof validateFlow>) =>
      result.errors.filter((e) => e.code === 'CONTRACT_VIOLATION');

    it('never checks a step that is not a validate step', () => {
      const result = validateFlow(
        config({ webExampleWithoutHash: true, metaExampleWithoutHash: true }),
        { strict: true },
      );
      expect(violations(result)).toEqual([]);
    });

    it('accepts a validate example whose out shows the failure its contract produces', () => {
      const result = validateFlow(
        config({
          validateExample: {
            in: withoutHash,
            out: [['return', { event: markValid(withoutHash, false) }]],
          },
        }),
        { strict: true },
      );
      expect(violations(result)).toEqual([]);
    });

    it('accepts a strict-mode drop for an event that breaks the contract', () => {
      const result = validateFlow(
        config({
          mode: 'strict',
          validateExample: { in: withoutHash, out: [['return', false]] },
        }),
        { strict: true },
      );
      expect(violations(result)).toEqual([]);
    });

    it('judges a validate example on its own settings merged over the step settings', () => {
      const result = validateFlow(
        config({
          mode: 'pass',
          validateExample: {
            in: withoutHash,
            settings: { mode: 'strict' },
            out: [['return', false]],
          },
        }),
        { strict: true },
      );
      expect(result.errors).toEqual([]);
    });

    it('judges a validate example on its own contract setting', () => {
      const result = validateFlow(
        config({
          validateExample: {
            in: withoutHash,
            settings: { contract: ['$contract.default'] },
            out: [['return', { event: withoutHash }]],
          },
        }),
        { strict: true },
      );
      expect(result.errors).toEqual([]);
    });

    it("reports a validate example's own contract that does not resolve", () => {
      const result = validateFlow(
        config({
          validateExample: {
            in: withHash,
            settings: { contract: ['$contract.missing'] },
            out: [['return', { event: withHash }]],
          },
        }),
        { strict: true },
      );
      expect(result.errors).toEqual([
        expect.objectContaining({
          path: 'flows.server.transformers.validate.examples.example.settings.contract.0',
          code: 'UNRESOLVED_CONTRACT',
        }),
      ]);
    });

    it('skips a validate example whose own contract setting is not a list', () => {
      const result = validateFlow(
        config({
          validateExample: {
            in: withHash,
            settings: { contract: '$contract.default' },
            out: [['return', { event: withHash }]],
          },
        }),
        { strict: true },
      );
      expect(result.details.skipped).toContainEqual(
        expect.objectContaining({
          path: 'flows.server.transformers.validate.examples.example',
          check: 'flow:contract-examples',
          code: 'CONTRACT_NOT_STATIC',
        }),
      );
    });

    it('derives entity and action from the name of a name-only in', () => {
      const nameOnly = { name: 'order complete', data: { id: 1, value: 2 } };
      const result = validateFlow(
        config({
          contractSetting: [
            {
              events: {
                order: {
                  complete: {
                    type: 'object',
                    properties: {
                      data: { type: 'object', required: ['currency'] },
                    },
                  },
                },
              },
            },
          ],
          validateExample: {
            in: nameOnly,
            out: [['return', { event: nameOnly }]],
          },
        }),
        { strict: true },
      );
      expect(violations(result)).toEqual([
        expect.objectContaining({
          path: 'flows.server.transformers.validate.examples.example.out',
          message: expect.stringContaining('"currency"'),
        }),
      ]);
    });

    it('accepts a validate example whose out passes a valid event on', () => {
      const result = validateFlow(
        config({
          validateExample: {
            in: withHash,
            out: [['return', { event: withHash }]],
          },
        }),
        { strict: true },
      );
      expect(violations(result)).toEqual([]);
    });

    it('flags a validate example whose out claims the wrong verdict', () => {
      const result = validateFlow(
        config({
          validateExample: {
            in: withoutHash,
            out: [['return', { event: withoutHash }]],
          },
        }),
        { strict: true },
      );
      expect(result.errors.map((e) => e.path)).toContain(
        'flows.server.transformers.validate.examples.example.out',
      );
    });

    const wrongVerdicts: Array<
      [string, 'strict' | 'pass', typeof withHash | typeof withoutHash, unknown]
    > = [
      ['a drop of a valid event', 'strict', withHash, [['return', false]]],
      [
        'valid false on a valid event',
        'pass',
        withHash,
        [['return', { event: markValid(withHash, false) }]],
      ],
      [
        'a strict-mode pass of an invalid event',
        'strict',
        withoutHash,
        [['return', { event: markValid(withoutHash, false) }]],
      ],
    ];

    it.each(wrongVerdicts)('flags %s', (_label, mode, input, out) => {
      const result = validateFlow(
        config({ mode, validateExample: { in: input, out } }),
        { strict: true },
      );
      expect(violations(result).map((e) => e.path)).toEqual([
        'flows.server.transformers.validate.examples.example.out',
      ]);
    });

    it('reports a wrong verdict as a warning without --strict', () => {
      const result = validateFlow(
        config({
          validateExample: {
            in: withoutHash,
            out: [['return', { event: withoutHash }]],
          },
        }),
      );
      expect(violations(result)).toEqual([]);
      expect(result.warnings.map((w) => w.path)).toContain(
        'flows.server.transformers.validate.examples.example.out',
      );
    });

    it('skips a validate step whose contract setting is not a list', () => {
      const result = validateFlow(
        config({
          contractSetting: '$contract.server',
          validateExample: {
            in: withoutHash,
            out: [['return', { event: markValid(withoutHash, false) }]],
          },
        }),
        { strict: true },
      );
      expect(violations(result)).toEqual([]);
    });

    it('checks nothing in a config without validate steps, even with a contract block', () => {
      const result = validateFlow(
        config({ noValidateStep: true, metaExampleWithoutHash: true }),
        { strict: true },
      );
      expect(violations(result)).toEqual([]);
    });

    it('keeps the contract block as the IntelliSense reference', () => {
      const result = validateFlow(
        config({ noValidateStep: true, metaExampleWithoutHash: true }),
        { strict: true },
      );
      expect(result.details.context).toEqual(
        expect.objectContaining({
          contract: expect.arrayContaining([
            expect.objectContaining({ entity: 'order' }),
          ]),
        }),
      );
    });
  });

  describe('StepOut compare', () => {
    const event = {
      name: 'page view',
      entity: 'page',
      action: 'view',
      data: { id: '/' },
    };

    function chain(opts: { out: unknown; nextIn: unknown }) {
      return {
        version: 4,
        flows: {
          default: {
            config: { platform: 'server' },
            sources: {
              x: {
                package: '@walkeros/server-source-express',
                next: 't',
                examples: { a: { in: { path: '/' }, out: opts.out } },
              },
            },
            transformers: {
              t: {
                package: '@walkeros/transformer-enricher',
                examples: { b: { in: opts.nextIn, out: [['return', event]] } },
              },
            },
          },
        },
      };
    }

    it.each([
      ['source elb StepOut', [['elb', event]]],
      ['transformer return {event}', [['return', { event }]]],
      ['transformer return bare event', [['return', event]]],
      ['transformer return fan-out', [['return', [{ event }, { event }]]]],
      [
        'an effect list with a non-event head first',
        [
          ['response', { status: 200 }],
          ['elb', event],
        ],
      ],
      ['bare event (back compat)', event],
    ])('accepts %s against a matching in', (_label, out) => {
      const result = validateFlow(chain({ out, nextIn: event }), {
        strict: true,
      });
      expect(
        result.errors.filter((e) => e.code === 'INCOMPATIBLE_EXAMPLES'),
      ).toEqual([]);
      expect(
        result.warnings.some((w) =>
          w.message.includes('missing out or in examples'),
        ),
      ).toBe(false);
    });

    it.each([
      ['return false', [['return', false]]],
      ['response only', [['response', { status: 200 }]]],
      ['message.ack only', [['message.ack']]],
      ['an empty effect list', []],
    ])('treats %s as no comparable out (warning, not error)', (_label, out) => {
      const result = validateFlow(chain({ out, nextIn: event }), {
        strict: false,
      });
      expect(
        result.errors.filter((e) => e.code === 'INCOMPATIBLE_EXAMPLES'),
      ).toEqual([]);
      expect(
        result.warnings.some((w) =>
          w.message.includes('missing out or in examples'),
        ),
      ).toBe(true);
    });

    it('still rejects a StepOut whose event does not match the next in', () => {
      const result = validateFlow(
        chain({
          out: [['return', { event: { foo: 1, bar: 2 } }]],
          nextIn: event,
        }),
        { strict: true },
      );
      expect(
        result.errors.some((e) => e.code === 'INCOMPATIBLE_EXAMPLES'),
      ).toBe(true);
    });
  });
});

describe('closed schemas (silent failures E1, E7, E10, E11, E14, E24, E25, E26)', () => {
  const code = {
    type: 'console',
    init: '$code:() => {}',
    push: '$code:(event) => { console.log(event.name); }',
  };

  it('E1: rejects unknown keys inside a destination config', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: { platform: 'web' },
          destinations: {
            console: {
              config: {
                queueMaxx: 5,
                mappingg: { page: { view: { name: 'pv' } } },
                consentt: { marketing: true },
              },
              code,
            },
          },
        },
      },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.map((e) => [e.code, e.path])).toEqual([
      ['UNKNOWN_KEY', 'flows.default.destinations.console.config.queueMaxx'],
      ['UNKNOWN_KEY', 'flows.default.destinations.console.config.mappingg'],
      ['UNKNOWN_KEY', 'flows.default.destinations.console.config.consentt'],
    ]);
  });

  it('E1: an unknown key on a destination entry is an error', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: { platform: 'web' },
          destinations: {
            console: { validate: { data: { type: 'object' } }, code },
          },
        },
      },
    });
    expect(result.errors).toEqual([
      expect.objectContaining({
        path: 'flows.default.destinations.console.validate',
        code: 'UNKNOWN_KEY',
      }),
    ]);
  });

  it('collector.consentDenied is a known key; an unknown collector key is not', () => {
    const flow = (collector: Record<string, unknown>) => ({
      version: 4,
      flows: { default: { config: { platform: 'server' }, collector } },
    });
    expect(validateFlow(flow({ consentDenied: 'skip' })).errors).toEqual([]);
    expect(validateFlow(flow({ consentDeny: 'skip' })).errors).toEqual([
      expect.objectContaining({
        path: 'flows.default.collector.consentDeny',
        code: 'UNKNOWN_KEY',
      }),
    ]);
  });

  it('E2: rejects an inline code key the bundler would drop', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: { platform: 'web' },
          destinations: {
            console: { code: { ...code, onConsent: '$code:() => {}' } },
          },
        },
      },
    });
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toMatchObject({
      path: 'flows.default.destinations.console.code',
      code: 'SCHEMA_VALIDATION',
    });
    expect(result.errors[0].message).toContain('onConsent');
  });

  it('E2: accepts on, pushBatch and destroy in inline code', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: { platform: 'web' },
          destinations: {
            console: {
              config: { batch: 10 },
              code: {
                ...code,
                on: '$code:(type) => {}',
                pushBatch: '$code:(batch) => {}',
                destroy: '$code:() => {}',
              },
            },
          },
        },
      },
    });
    expect(result.errors).toEqual([]);
  });

  it('E3: rejects a batch on inline code without pushBatch', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: { platform: 'web' },
          destinations: { console: { config: { batch: 10 }, code } },
        },
      },
    });
    expect(result.errors).toEqual([
      expect.objectContaining({
        path: 'flows.default.destinations.console',
        code: 'BATCH_WITHOUT_PUSH_BATCH',
      }),
    ]);
  });

  it('E7: rejects a mapping value with key and fn', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: { platform: 'web' },
          destinations: {
            console: {
              config: {
                mapping: {
                  page: {
                    view: {
                      data: {
                        map: {
                          title: {
                            key: 'data.title',
                            fn: '$code:(v) => String(v).toUpperCase()',
                          },
                        },
                      },
                    },
                  },
                },
              },
              code,
            },
          },
        },
      },
    });
    expect(result.errors).toEqual([
      expect.objectContaining({
        path: 'flows.default.destinations.console.config.mapping.page.view.data.map.title',
        code: 'MAPPING_VALUE_PRODUCERS',
        message: expect.stringContaining('`fn` never runs'),
      }),
    ]);
  });

  it('E14: rejects a mapping object without an operator', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: { platform: 'server' },
          destinations: {
            rec: {
              code: { type: 'rec', push: '$code:(event, ctx) => {}' },
              config: {
                data: { total: 'data.total', currency: 'data.currency' },
              },
            },
          },
        },
      },
    });
    expect(result.errors).toEqual([
      expect.objectContaining({
        path: 'flows.default.destinations.rec.config.data',
        code: 'MAPPING_VALUE_NO_OPERATOR',
      }),
    ]);
  });

  it('E24, E25: rejects mapping fields with no effect at a source and a destination', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        default: {
          config: { platform: 'web' },
          sources: {
            s: {
              code,
              config: { mapping: { page: { view: { data: 'data' } } } },
            },
          },
          destinations: {
            d: {
              code,
              config: {
                mapping: { page: { view: { extend: { name: 'x' } } } },
              },
            },
          },
        },
      },
    });
    expect(result.errors.map((e) => [e.code, e.path])).toEqual([
      ['MAPPING_NO_OP', 'flows.default.sources.s'],
      ['MAPPING_NO_OP', 'flows.default.destinations.d'],
    ]);
    expect(result.errors[0].message).toContain(
      'edit the event at a source with `policy`',
    );
    expect(result.errors[1].message).toContain(
      'applies only inside the `settings.mapping` of a package that ships default rules, such as `@walkeros/transformer-ga4`',
    );
  });

  it.each([
    ['$flow. tracking-server.url', 'tracking-server'],
    ['$flow.1st.url', '1st'],
    ['https://$flow.web.url/e', 'tracking-server'],
    ['$store.cache.key', 'tracking-server'],
    ['$secret.api_key', 'tracking-server'],
    ['see $contract.web', 'tracking-server'],
  ])('E26: rejects %s', (url, serverName) => {
    const result = validateFlow({
      version: 4,
      flows: {
        [serverName]: {
          config: { platform: 'server', url: 'https://collect.example.com' },
        },
        web: {
          config: { platform: 'web' },
          destinations: { api: { code, config: { settings: { url } } } },
        },
      },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        path: 'flows.web.destinations.api.config.settings.url',
        code: 'MALFORMED_REFERENCE',
      }),
    );
  });

  it('E26: a valid hyphenated $flow reference passes', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        'tracking-server': {
          config: { platform: 'server', url: 'https://collect.example.com' },
        },
        web: {
          config: { platform: 'web' },
          destinations: {
            api: {
              code,
              config: { settings: { url: '$flow.tracking-server.url' } },
            },
          },
        },
      },
    });
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it('E11: an empty $flow value is unresolved, not inlined', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        server: {
          config: {
            platform: 'server',
            url: 'https://collect.example.com',
            settings: { region: '' },
          },
        },
        web: {
          config: { platform: 'web' },
          destinations: {
            api: {
              code,
              config: { settings: { region: '$flow.server.settings.region' } },
            },
          },
        },
      },
    });
    expect(result.errors).toEqual([
      {
        path: 'flows.web',
        message:
          '$flow.server.settings.region is empty. Set flows.server.config.settings.region.',
        code: 'UNRESOLVED_REFERENCE',
      },
    ]);
  });

  it('E10: a validate step contract with $env is recorded in details.skipped', () => {
    const result = validateFlow(
      {
        version: 4,
        contract: {
          web: {
            events: {
              product: {
                view: {
                  type: 'object',
                  required: ['data'],
                  properties: {
                    data: {
                      type: 'object',
                      properties: {
                        price: { type: 'number', minimum: '$env.MIN_PRICE' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        flows: {
          default: {
            config: { platform: 'web' },
            transformers: {
              validate: {
                package: '@walkeros/transformer-validate',
                config: {
                  settings: { contract: ['$contract.web'], mode: 'strict' },
                },
                examples: {
                  cheap: {
                    in: {
                      name: 'product view',
                      entity: 'product',
                      action: 'view',
                      data: { price: 1 },
                    },
                    out: [
                      [
                        'return',
                        {
                          event: {
                            name: 'product view',
                            entity: 'product',
                            action: 'view',
                            data: { price: 1 },
                          },
                        },
                      ],
                    ],
                  },
                },
              },
            },
          },
        },
      },
      { strict: true },
    );
    expect(result.errors).toEqual([]);
    expect(result.details.skipped).toContainEqual(
      expect.objectContaining({
        path: 'flows.default.transformers.validate',
        check: 'flow:contract-examples',
        code: 'CONTRACT_NOT_STATIC',
      }),
    );
  });

  it('rejects logger.format on a web flow, accepts it on a server flow', () => {
    const flow = (platform: string) => ({
      version: 4,
      flows: {
        default: {
          config: { platform },
          collector: { logger: { level: 'WARN', format: 'json' } },
          destinations: {
            d: { code, config: { logger: { format: 'text' } } },
          },
        },
      },
    });
    expect(validateFlow(flow('server')).errors).toEqual([]);
    expect(
      validateFlow(flow('web')).errors.map((e) => [e.code, e.path]),
    ).toEqual([
      ['WEB_LOGGER_FORMAT', 'flows.default.collector.logger.format'],
      [
        'WEB_LOGGER_FORMAT',
        'flows.default.destinations.d.config.logger.format',
      ],
    ]);
  });
});

describe('served flows (flow:served)', () => {
  const file = (listing: Record<string, string>) => ({
    version: 4,
    flows: {
      server: { config: { platform: 'server', bundle: { flows: listing } } },
      casamoda: { config: { platform: 'web' } },
      edge: { config: { platform: 'server' } },
    },
  });

  it.each([
    'SERVED_FLOWS_NOT_SERVER',
    'SERVED_FLOW_NOT_WEB',
    'SERVED_PATH_INVALID',
    'SERVED_PATH_CONFLICT',
  ])('%s is a validate code', (code) => {
    expect(VALIDATE_CODES).toContain(code);
  });

  it('runs once per run, right after flow:structure', () => {
    const result = validateFlow(file({ casamoda: 'casamoda/walker.js' }));
    expect(result.errors).toEqual([]);
    const checks = result.details.scope?.checks ?? [];
    expect(checks.filter((check) => check === 'flow:served')).toHaveLength(1);
    expect(checks[checks.indexOf('flow:structure') + 1]).toBe('flow:served');
  });

  it('refuses a path inside node_modules', () => {
    const result = validateFlow(file({ casamoda: 'node_modules/walker.js' }));
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      {
        path: 'flows.server.config.bundle.flows.casamoda',
        code: 'SERVED_PATH_CONFLICT',
        message:
          '"node_modules/walker.js" collides with "node_modules", which the server build writes',
        value: 'node_modules/walker.js',
      },
    ]);
  });

  it('reads the listed flow from the whole file under --flow server', () => {
    const result = validateFlow(file({ edge: 'edge/walker.js' }), {
      flow: 'server',
    });
    expect(result.errors).toEqual([
      {
        path: 'flows.server.config.bundle.flows.edge',
        code: 'SERVED_FLOW_NOT_WEB',
        message:
          'Flow "edge" has platform "server": a served flow is a web flow',
      },
    ]);
  });

  it('skips a server flow with earlier errors', () => {
    const result = validateFlow({
      version: 4,
      flows: {
        server: {
          config: { platform: 'server', bundle: { flows: { casamoda: 1 } } },
        },
        casamoda: { config: { platform: 'web' } },
      },
    });
    expect(result.details.skipped).toContainEqual(
      expect.objectContaining({
        path: 'flows.server',
        check: 'flow:served',
        code: 'GATED_BY_ERRORS',
      }),
    );
  });
});

describe('package settings check (flow:package-settings)', () => {
  beforeEach(() => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => new Response(null, { status: 404 }));
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('resolves step packages once per flow, sharing each step config with that flow and leaving it unchanged', async () => {
    const pkg = '@walkeros/web-destination-api';
    const step = (i: number) => ({
      package: `${pkg}@1.0.0`,
      config: { settings: { url: `https://example.com/${i}` } },
    });
    await validate('flow', {
      version: 4,
      flows: {
        default: {
          config: { platform: 'web', bundle: { packages: { [pkg]: {} } } },
          destinations: { d0: step(0), d1: step(1), d2: step(2) },
        },
      },
    });

    expect(mockResolver).toHaveBeenCalledTimes(1);
    const [[flow]] = mockResolver.mock.calls;
    const [call] = mockResolver.mock.results;
    if (call?.type !== 'return') throw new Error('No resolver returned');
    const { normalizedFlow } = call.value('destination', 'd1');
    expect(call.value('destination', 'd0').normalizedFlow).toBe(normalizedFlow);
    expect(normalizedFlow.destinations?.d1?.config).toBe(
      flow.destinations?.d1?.config,
    );
    expect(flow.destinations?.d1?.package).toBe(`${pkg}@1.0.0`);
    expect(flow.config?.bundle?.packages).toEqual({ [pkg]: {} });
  });

  const api = '@walkeros/web-destination-api';
  const longVersion = '1'.repeat(1000);
  const refusedVersion = `could not be loaded: Invalid version (1000 characters) for ${api}`;
  it.each<[string, Record<string, { version: string }>, string, string[]]>([
    [
      'an inline version',
      {},
      `${api}@${longVersion}`,
      [
        `Schema for ${api}@${longVersion} ${refusedVersion}`,
        `Schema for ${api} ${refusedVersion}`,
        `Schema for ${api} ${refusedVersion}`,
      ],
    ],
    [
      'a config.bundle.packages pin',
      { [api]: { version: longVersion } },
      api,
      [
        `Schema for ${api} ${refusedVersion}`,
        `Schema for ${api} ${refusedVersion}`,
        `Schema for ${api} ${refusedVersion}`,
      ],
    ],
  ])(
    'names %s over 100 characters by its length in every step it reaches',
    async (_case, packages, first, reasons) => {
      const result = await validate('flow', {
        version: 4,
        flows: {
          default: {
            config: { platform: 'web', bundle: { packages } },
            destinations: {
              d0: { package: first },
              d1: { package: api },
              d2: { package: api },
            },
          },
        },
      });

      expect(
        (result.details.skipped ?? [])
          .filter((skip) => skip.check === 'flow:package-settings')
          .map((skip) => skip.reason),
      ).toEqual(reasons);
    },
  );

  it('names a refused package name over 214 characters by its length in every step it reaches', async () => {
    const long = 'a'.repeat(1000);
    const result = await validate('flow', {
      version: 4,
      flows: {
        default: {
          config: { platform: 'web' },
          destinations: {
            d0: { package: long },
            d1: { package: '@walkeros/web-destination-api' },
            d2: { package: '@walkeros/web-destination-api' },
          },
        },
      },
    });

    const reason =
      'could not be loaded: Invalid package name (1000 characters)';
    expect(
      (result.details.skipped ?? [])
        .filter((skip) => skip.check === 'flow:package-settings')
        .map((skip) => skip.reason),
    ).toEqual([
      `Schema for ${long} ${reason}`,
      `Schema for @walkeros/web-destination-api ${reason}`,
      `Schema for @walkeros/web-destination-api ${reason}`,
    ]);
  });
});
