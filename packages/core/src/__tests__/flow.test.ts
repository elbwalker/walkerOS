import { z } from 'zod';
import {
  JsonSchema,
  FlowSchema,
  ConfigSchema,
  SourceSchema,
  DestinationSchema,
  StoreSchema,
  parseConfig,
  safeParseConfig,
  parseFlow,
  safeParseFlow,
  configJsonSchema,
  flowJsonSchema,
  sourceJsonSchema,
  destinationJsonSchema,
} from '../schemas/flow';
import {
  FlowCycleError,
  FlowReferenceError,
  getFlowContract,
  getFlowSettings,
  getPlatform,
  packageNameToVariable,
} from '../flow';
import { compareInventory } from '../inventory';
import { addEventShape, emptyShapes } from '../shapes';
import type { Flow } from '../types';

describe('Flow Schemas', () => {
  // ========================================
  // v4 Schema Shape Tests
  // ========================================

  describe('v4 schema', () => {
    test('rejects v3 shape', () => {
      const v3 = { version: 3, flows: { web: { web: {} } } };
      const ok = JsonSchema.safeParse(v3).success;
      expect(ok).toBe(false);
    });

    test('accepts new config shape', () => {
      const v4 = {
        version: 4,
        flows: {
          server: {
            config: {
              platform: 'server',
              url: 'https://api.example.com/collect',
              bundle: { packages: { '@walkeros/server-source-express': {} } },
            },
          },
        },
      };
      expect(JsonSchema.safeParse(v4).success).toBe(true);
    });

    test('rejects unknown platform value', () => {
      const bad = {
        version: 4,
        flows: { x: { config: { platform: 'edge' } } },
      };
      expect(JsonSchema.safeParse(bad).success).toBe(false);
    });
  });

  // ========================================
  // SourceSchema Tests
  // ========================================

  describe('SourceSchema', () => {
    test('accepts valid source reference with minimal fields', () => {
      const validSource = {
        package: '@walkeros/web-source-browser',
      };
      expect(SourceSchema.parse(validSource)).toEqual(validSource);
    });

    test('accepts source reference with all fields', () => {
      const validSource = {
        package: '@walkeros/web-source-browser@2.0.0',
        config: {
          settings: {
            pageview: true,
            session: true,
          },
        },
        env: {
          debug: true,
        },
        primary: true,
      };
      expect(SourceSchema.parse(validSource)).toEqual(validSource);
    });

    test('accepts package with version specifiers', () => {
      expect(
        SourceSchema.parse({
          package: '@walkeros/web-source-browser@2.0.0',
        }),
      ).toHaveProperty('package', '@walkeros/web-source-browser@2.0.0');

      expect(
        SourceSchema.parse({
          package: '@walkeros/web-source-browser@^2.0.0',
        }),
      ).toHaveProperty('package', '@walkeros/web-source-browser@^2.0.0');

      expect(
        SourceSchema.parse({
          package: '@walkeros/web-source-browser@latest',
        }),
      ).toHaveProperty('package', '@walkeros/web-source-browser@latest');
    });

    test('rejects empty package name', () => {
      expect(() => SourceSchema.parse({ package: '' })).toThrow(
        'Package name cannot be empty',
      );
    });

    test('accepts empty object (runtime validation requires package or code)', () => {
      // Schema allows empty object; bundler validates that package or code is present
      expect(() => SourceSchema.parse({})).not.toThrow();
    });

    test('accepts import alongside package', () => {
      expect(() =>
        SourceSchema.parse({
          package: '@walkeros/web-source-browser',
          import: 'sourceBrowser',
        }),
      ).not.toThrow();
    });

    test('rejects import without package', () => {
      expect(() => SourceSchema.parse({ import: 'sourceBrowser' })).toThrow(
        '`import` requires `package`',
      );
    });

    test('rejects import combined with inline code', () => {
      expect(() =>
        SourceSchema.parse({
          package: '@walkeros/web-source-browser',
          import: 'sourceBrowser',
          code: { push: '$code:() => {}' },
        }),
      ).toThrow('`import` cannot be combined with inline `code`');
    });

    test('accepts inline code object', () => {
      const validSource = {
        code: {
          type: 'logger',
          push: '$code:(event) => console.log(event)',
        },
        config: {},
      };
      expect(() => SourceSchema.parse(validSource)).not.toThrow();
    });

    test('allows unknown config structure', () => {
      const validSource = {
        package: '@walkeros/web-source-browser',
        config: {
          anything: 'goes',
          nested: { deeply: { structured: true } },
        },
      };
      expect(SourceSchema.parse(validSource)).toEqual(validSource);
    });
  });

  // ========================================
  // DestinationSchema Tests
  // ========================================

  describe('DestinationSchema', () => {
    test('accepts valid destination reference with minimal fields', () => {
      const validDest = {
        package: '@walkeros/web-destination-gtag',
      };
      expect(DestinationSchema.parse(validDest)).toEqual(validDest);
    });

    test('accepts destination reference with all fields', () => {
      const validDest = {
        package: '@walkeros/web-destination-gtag@2.0.0',
        config: {
          settings: {
            ga4: {
              measurementId: 'G-XXXXXXXXXX',
            },
          },
          mapping: {
            page: {
              view: {
                name: 'page_view',
              },
            },
          },
        },
        env: {
          production: true,
        },
      };
      expect(DestinationSchema.parse(validDest)).toEqual(validDest);
    });

    test('rejects empty package name', () => {
      expect(() => DestinationSchema.parse({ package: '' })).toThrow(
        'Package name cannot be empty',
      );
    });

    test('accepts empty object (runtime validation requires package or code)', () => {
      // Schema allows empty object; bundler validates that package or code is present
      expect(() => DestinationSchema.parse({})).not.toThrow();
    });

    test('accepts inline code object', () => {
      const validDest = {
        code: {
          type: 'logger',
          push: '$code:(event) => console.log(event)',
        },
        config: {},
      };
      expect(() => DestinationSchema.parse(validDest)).not.toThrow();
    });
  });

  // ========================================
  // FlowSchema Tests (single flow)
  // ========================================

  describe('FlowSchema', () => {
    test('accepts minimal valid web flow', () => {
      const validFlow = {
        config: { platform: 'web' },
      };
      expect(() => FlowSchema.parse(validFlow)).not.toThrow();
    });

    test('accepts minimal valid server flow', () => {
      const validFlow = {
        config: { platform: 'server' },
      };
      expect(() => FlowSchema.parse(validFlow)).not.toThrow();
    });

    test('accepts complete valid server flow', () => {
      const validFlow = {
        config: {
          platform: 'server',
          bundle: {
            packages: {
              '@walkeros/collector': { version: 'latest' },
            },
          },
        },
        sources: {
          gcp: {
            package: '@walkeros/server-source-gcp',
            config: { port: 8080 },
          },
        },
        destinations: {
          api: {
            package: '@walkeros/server-destination-api',
            config: { endpoint: 'https://api.example.com' },
          },
        },
        collector: {
          globals: {
            currency: 'USD',
          },
        },
        variables: {
          API_KEY: 'secret',
          DEBUG: 'false',
        },
      };
      expect(() => FlowSchema.parse(validFlow)).not.toThrow();
    });

    test('accepts complete valid web flow', () => {
      const validFlow = {
        config: {
          platform: 'web',
          settings: {
            windowCollector: 'collector',
            windowElb: 'elb',
          },
          bundle: {
            packages: {
              '@walkeros/collector': { imports: ['startFlow'] },
            },
          },
        },
        sources: {
          browser: {
            package: '@walkeros/web-source-browser',
            config: { pageview: true },
          },
        },
        destinations: {
          gtag: {
            package: '@walkeros/web-destination-gtag',
            config: { measurementId: 'G-123' },
          },
        },
        variables: { GA_ID: 'G-123' },
      };
      expect(() => FlowSchema.parse(validFlow)).not.toThrow();
    });

    test('accepts empty flow (config is optional)', () => {
      expect(() => FlowSchema.parse({})).not.toThrow();
    });

    test('rejects flow with invalid platform value', () => {
      expect(() => FlowSchema.parse({ config: { platform: 'edge' } })).toThrow(
        z.ZodError,
      );
    });

    test('accepts variables at flow level', () => {
      const flow = {
        config: { platform: 'web' },
        variables: {
          STRING: 'value',
          NUMBER: 42,
          BOOLEAN: true,
        },
      };
      const parsed = FlowSchema.parse(flow);
      expect(parsed.variables).toEqual({
        STRING: 'value',
        NUMBER: 42,
        BOOLEAN: true,
      });
    });

    test('accepts bundle.packages inside config', () => {
      const flow = {
        config: {
          platform: 'web',
          bundle: {
            packages: {
              '@walkeros/collector': {
                version: 'latest',
                imports: ['startFlow'],
              },
              '@walkeros/web-source-browser': { version: '^2.0.0' },
            },
          },
        },
      };
      const parsed = FlowSchema.parse(flow);
      expect(parsed.config?.bundle?.packages).toBeDefined();
    });
  });

  // ========================================
  // JsonSchema Tests (root walkeros.config.json)
  // ========================================

  describe('JsonSchema', () => {
    test('accepts minimal valid setup', () => {
      const validSetup = {
        version: 4 as const,
        flows: {
          prod: {
            config: { platform: 'web' },
          },
        },
      };
      expect(() => JsonSchema.parse(validSetup)).not.toThrow();
    });

    test('accepts complete valid setup', () => {
      const validSetup = {
        version: 4 as const,
        $schema: 'https://walkeros.io/schema/flow/v4.json',
        variables: {
          CURRENCY: 'USD',
          GA4_ID: 'G-XXXXXXXXXX',
        },
        flows: {
          web_prod: {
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
          server_prod: {
            config: { platform: 'server' },
            destinations: {
              api: {
                package: '@walkeros/server-destination-api',
              },
            },
          },
        },
      };
      expect(() => JsonSchema.parse(validSetup)).not.toThrow();
    });

    test('requires version field', () => {
      expect(() =>
        JsonSchema.parse({
          flows: { prod: { config: { platform: 'web' } } },
        }),
      ).toThrow();
    });

    test('requires version to be 4', () => {
      expect(() =>
        JsonSchema.parse({
          version: 1,
          flows: { prod: { config: { platform: 'web' } } },
        }),
      ).toThrow();

      expect(() =>
        JsonSchema.parse({
          version: 3,
          flows: { prod: { config: { platform: 'web' } } },
        }),
      ).toThrow();

      expect(
        JsonSchema.parse({
          version: 4,
          flows: { prod: { config: { platform: 'web' } } },
        }),
      ).toBeDefined();
    });

    test('validates $schema as URL when provided', () => {
      expect(() =>
        JsonSchema.parse({
          version: 4,
          $schema: 'not-a-url',
          flows: { prod: { config: { platform: 'web' } } },
        }),
      ).toThrow();

      expect(
        JsonSchema.parse({
          version: 4,
          $schema: 'https://walkeros.io/schema/flow/v4.json',
          flows: { prod: { config: { platform: 'web' } } },
        }),
      ).toHaveProperty('$schema', 'https://walkeros.io/schema/flow/v4.json');
    });

    test('requires at least one flow', () => {
      expect(() =>
        JsonSchema.parse({
          version: 4,
          flows: {},
        }),
      ).toThrow('At least one flow is required');
    });

    test('validates variables as primitive record', () => {
      expect(
        JsonSchema.parse({
          version: 4,
          variables: {
            STRING: 'value',
            NUMBER: 42,
            BOOLEAN: true,
          },
          flows: { prod: { config: { platform: 'web' } } },
        }),
      ).toHaveProperty('variables', {
        STRING: 'value',
        NUMBER: 42,
        BOOLEAN: true,
      });
    });

    test('validates multiple flows with different platforms', () => {
      const validSetup = {
        version: 4 as const,
        flows: {
          web_prod: { config: { platform: 'web' } },
          web_stage: { config: { platform: 'web' } },
          server_prod: { config: { platform: 'server' } },
          server_stage: { config: { platform: 'server' } },
        },
      };
      expect(() => JsonSchema.parse(validSetup)).not.toThrow();
    });

    test('accepts optional contract property', () => {
      const setup = {
        version: 4 as const,
        contract: {
          default: {
            events: {
              product: {
                add: { properties: { data: { type: 'object' } } },
              },
            },
          },
        },
        flows: { default: { config: { platform: 'web' } } },
      };
      const result = JsonSchema.parse(setup);
      expect(result.contract).toBeDefined();
    });
  });

  // ========================================
  // Helper Function Tests
  // ========================================

  describe('parseConfig', () => {
    test('successfully parses valid setup', () => {
      const validSetup = {
        version: 4,
        flows: {
          prod: { config: { platform: 'web' } },
        },
      };
      expect(() => parseConfig(validSetup)).not.toThrow();
    });

    test('throws ZodError for invalid setup', () => {
      expect(() => parseConfig({})).toThrow(z.ZodError);
      expect(() => parseConfig({ version: 4 })).toThrow(z.ZodError);
    });
  });

  describe('safeParseConfig', () => {
    test('returns success for valid setup', () => {
      const validSetup = {
        version: 4,
        flows: {
          prod: { config: { platform: 'web' } },
        },
      };
      const result = safeParseConfig(validSetup);
      expect(result.success).toBe(true);
    });

    test('returns error for invalid setup', () => {
      const result = safeParseConfig({});
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBeInstanceOf(z.ZodError);
        expect(result.error.issues.length).toBeGreaterThan(0);
      }
    });

    test('provides detailed error messages', () => {
      const result = safeParseConfig({
        version: 4,
        flows: {},
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        const errorMessages = result.error.issues.map((issue) => issue.message);
        expect(errorMessages).toContain('At least one flow is required');
      }
    });
  });

  describe('parseFlow', () => {
    test('successfully parses valid flow', () => {
      const validFlow = { config: { platform: 'web' } };
      expect(() => parseFlow(validFlow)).not.toThrow();
    });

    test('parses empty flow (config optional)', () => {
      expect(() => parseFlow({})).not.toThrow();
    });

    test('throws ZodError for invalid flow', () => {
      expect(() => parseFlow({ config: { platform: 'invalid' } })).toThrow(
        z.ZodError,
      );
    });
  });

  describe('safeParseFlow', () => {
    test('returns success for valid flow', () => {
      const validFlow = { config: { platform: 'server' } };
      const result = safeParseFlow(validFlow);
      expect(result.success).toBe(true);
    });

    test('returns error for invalid flow', () => {
      const result = safeParseFlow({ config: { platform: 'invalid' } });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBeInstanceOf(z.ZodError);
      }
    });
  });

  // ========================================
  // JSON Schema Generation Tests
  // ========================================

  describe('JSON Schema Generation', () => {
    /**
     * Since adding `.meta({id,title})` to schemas, Zod 4 emits top-level
     * schemas as `{ $schema, allOf: [{ $ref: '#/definitions/X' }], definitions: {X: {...}} }`
     * instead of inline `{ type: 'object', properties: {...} }`. Helper walks the
     * definitions container to validate the inner shape.
     */
    interface SchemaWithDefinitions {
      allOf?: Array<{ $ref?: string }>;
      definitions?: Record<string, Record<string, unknown>>;
    }
    const getRootDefinition = (
      schema: SchemaWithDefinitions,
    ): Record<string, unknown> => {
      const ref = schema.allOf?.[0]?.$ref;
      const definitions = schema.definitions;
      if (!ref || !definitions) {
        throw new Error('Schema missing allOf/definitions structure');
      }
      const match = ref.match(/^#\/definitions\/(.+)$/);
      if (!match) throw new Error(`Unexpected $ref: ${ref}`);
      return definitions[match[1]];
    };

    test('configJsonSchema is valid JSON Schema', () => {
      expect(configJsonSchema).toHaveProperty('$schema');
      const root = getRootDefinition(configJsonSchema);
      expect(root).toHaveProperty('type', 'object');
      expect(root.properties).toHaveProperty('version');
      expect(root.properties).toHaveProperty('flows');
    });

    test('flowJsonSchema is valid JSON Schema', () => {
      expect(flowJsonSchema).toHaveProperty('$schema');
      const root = getRootDefinition(flowJsonSchema);
      expect(root).toHaveProperty('properties');
      expect(root.properties).toHaveProperty('config');
      expect(root.properties).toHaveProperty('sources');
      expect(root.properties).toHaveProperty('destinations');
    });

    test('sourceJsonSchema is valid JSON Schema', () => {
      expect(sourceJsonSchema).toHaveProperty('$schema');
      const root = getRootDefinition(sourceJsonSchema);
      expect(root).toHaveProperty('properties');
      expect(root.properties).toHaveProperty('package');
    });

    test('destinationJsonSchema is valid JSON Schema', () => {
      expect(destinationJsonSchema).toHaveProperty('$schema');
      const root = getRootDefinition(destinationJsonSchema);
      expect(root).toHaveProperty('properties');
      expect(root.properties).toHaveProperty('package');
    });
  });

  // ========================================
  // Real-world Scenario Tests
  // ========================================

  describe('Real-world Scenarios', () => {
    test('complete multi-flow setup', () => {
      const realWorldSetup = {
        version: 4,
        $schema: 'https://walkeros.io/schema/flow/v4.json',
        variables: {
          CURRENCY: 'USD',
          REGION: 'us-east-1',
        },
        flows: {
          web_production: {
            config: { platform: 'web' },
            sources: {
              browser: {
                package: '@walkeros/web-source-browser@2.0.0',
                config: {
                  settings: {
                    pageview: true,
                    session: true,
                  },
                },
                primary: true,
              },
            },
            destinations: {
              gtag: {
                package: '@walkeros/web-destination-gtag@2.0.0',
                config: {
                  settings: {
                    ga4: {
                      measurementId: 'G-PROD123',
                    },
                  },
                },
              },
            },
            collector: {
              globals: {
                currency: 'USD',
                environment: 'production',
              },
            },
            variables: {
              DEBUG: 'false',
            },
          },
          web_staging: {
            config: { platform: 'web' },
            sources: {
              browser: {
                package: '@walkeros/web-source-browser@2.0.0',
                config: {
                  settings: {
                    pageview: true,
                    session: true,
                  },
                },
                primary: true,
              },
            },
            destinations: {
              gtag: {
                package: '@walkeros/web-destination-gtag@2.0.0',
                config: {
                  settings: {
                    ga4: {
                      measurementId: 'G-STAGE456',
                    },
                  },
                },
              },
            },
            collector: {
              globals: {
                currency: 'USD',
                environment: 'staging',
              },
            },
            variables: {
              DEBUG: 'true',
            },
          },
          server_production: {
            config: { platform: 'server' },
            sources: {
              gcp: {
                package: '@walkeros/server-source-gcp@1.0.0',
                config: {
                  port: 8080,
                },
              },
            },
            destinations: {
              api: {
                package: '@walkeros/server-destination-api@1.0.0',
                config: {
                  endpoint: 'https://api.example.com',
                },
              },
            },
          },
        },
      };

      expect(() => parseConfig(realWorldSetup)).not.toThrow();
      const parsed = parseConfig(realWorldSetup);
      expect(Object.keys(parsed.flows)).toHaveLength(3);
      expect(parsed.flows.web_production.config?.platform).toBe('web');
      expect(parsed.flows.server_production.config?.platform).toBe('server');
    });

    test('setup with variable interpolation structure', () => {
      const setupWithVars = {
        version: 4,
        variables: {
          GA4_PROD: 'G-PROD123',
          GA4_STAGE: 'G-STAGE456',
          CURRENCY: 'USD',
        },
        flows: {
          prod: {
            config: { platform: 'web' },
            variables: {
              GA4_ID: 'G-PROD123', // Would be interpolated from $var.GA4_PROD
            },
          },
        },
      };

      expect(() => parseConfig(setupWithVars)).not.toThrow();
    });

    test('setup with variable reference structure', () => {
      const setupWithRefs = {
        version: 4,
        variables: {
          measurementId: 'G-PROD123',
        },
        flows: {
          prod: {
            config: { platform: 'web' },
            destinations: {
              gtag: {
                package: '@walkeros/web-destination-gtag',
                config: {
                  measurementId: '$var.measurementId',
                },
              },
            },
          },
        },
      };

      expect(() => parseConfig(setupWithRefs)).not.toThrow();
    });
  });

  // ========================================
  // Edge Cases and Error Handling
  // ========================================

  describe('Edge Cases', () => {
    test('handles empty strings in package names correctly', () => {
      expect(() => SourceSchema.parse({ package: '' })).toThrow(
        'Package name cannot be empty',
      );
    });

    test('handles null and undefined appropriately', () => {
      expect(() => JsonSchema.parse(null)).toThrow();
      expect(() => JsonSchema.parse(undefined)).toThrow();
    });

    test('handles deeply nested flow structures', () => {
      const deepFlow = {
        config: { platform: 'web' },
        destinations: {
          dest1: {
            package: '@scope/package',
            config: {
              level1: {
                level2: {
                  level3: {
                    level4: {
                      deepValue: 'found',
                    },
                  },
                },
              },
            },
          },
        },
      };
      expect(() => FlowSchema.parse(deepFlow)).not.toThrow();
    });

    test('validates flow names are non-empty strings', () => {
      const setup = {
        version: 4,
        flows: {
          '': { config: { platform: 'web' } }, // Empty string key
        },
      };
      // Zod record allows empty string keys, but this might be caught at application level
      expect(() => JsonSchema.parse(setup)).not.toThrow();
    });
  });

  // ========================================
  // New Features Tests
  // ========================================

  describe('Variables at Source/Destination Level', () => {
    test('accepts variables at source level', () => {
      const flow = {
        config: { platform: 'web' },
        sources: {
          browser: {
            package: '@walkeros/web-source-browser',
            variables: {
              SOURCE_VAR: 'source-specific',
              DEBUG: true,
            },
          },
        },
      };
      const parsed = FlowSchema.parse(flow);
      expect(parsed.sources?.browser.variables).toEqual({
        SOURCE_VAR: 'source-specific',
        DEBUG: true,
      });
    });

    test('accepts variables at destination level', () => {
      const flow = {
        config: { platform: 'web' },
        destinations: {
          gtag: {
            package: '@walkeros/web-destination-gtag',
            variables: {
              GA_ID: 'G-DEST-123',
              MEASUREMENT_ID: 'G-XYZ',
            },
          },
        },
      };
      const parsed = FlowSchema.parse(flow);
      expect(parsed.destinations?.gtag.variables).toEqual({
        GA_ID: 'G-DEST-123',
        MEASUREMENT_ID: 'G-XYZ',
      });
    });

    test('validates variables cascade from root to flow to source/destination', () => {
      const setup = {
        version: 4,
        variables: {
          GLOBAL: 'setup-level',
          OVERRIDE_TEST: 'setup',
        },
        flows: {
          prod: {
            config: { platform: 'web' },
            variables: {
              OVERRIDE_TEST: 'config',
              CONFIG_VAR: 'config-level',
            },
            destinations: {
              gtag: {
                package: '@walkeros/web-destination-gtag',
                variables: {
                  OVERRIDE_TEST: 'destination',
                  DEST_VAR: 'dest-level',
                },
              },
            },
          },
        },
      };
      expect(() => JsonSchema.parse(setup)).not.toThrow();
    });
  });

  describe('Packages Schema (inside config.bundle)', () => {
    test('accepts packages with version only', () => {
      const flow = {
        config: {
          platform: 'web',
          bundle: {
            packages: {
              '@walkeros/collector': { version: 'latest' },
              '@walkeros/web-source-browser': { version: '^2.0.0' },
            },
          },
        },
      };
      const parsed = FlowSchema.parse(flow);
      expect(
        parsed.config?.bundle?.packages?.['@walkeros/collector'].version,
      ).toBe('latest');
    });

    test('accepts packages with imports only', () => {
      const flow = {
        config: {
          platform: 'web',
          bundle: {
            packages: {
              '@walkeros/collector': { imports: ['startFlow', 'Collector'] },
            },
          },
        },
      };
      const parsed = FlowSchema.parse(flow);
      expect(
        parsed.config?.bundle?.packages?.['@walkeros/collector'].imports,
      ).toEqual(['startFlow', 'Collector']);
    });

    test('accepts packages with both version and imports', () => {
      const flow = {
        config: {
          platform: 'web',
          bundle: {
            packages: {
              '@walkeros/collector': {
                version: '2.0.0',
                imports: ['startFlow'],
              },
              '@walkeros/web-destination-gtag': {
                version: 'latest',
                imports: ['destinationGtag'],
              },
            },
          },
        },
      };
      const parsed = FlowSchema.parse(flow);
      expect(parsed.config?.bundle?.packages?.['@walkeros/collector']).toEqual({
        version: '2.0.0',
        imports: ['startFlow'],
      });
    });

    test('accepts packages with no properties (empty object)', () => {
      const flow = {
        config: {
          platform: 'web',
          bundle: {
            packages: {
              '@walkeros/collector': {},
            },
          },
        },
      };
      expect(() => FlowSchema.parse(flow)).not.toThrow();
    });

    test('accepts bundle.overrides for transitive deps', () => {
      const flow = {
        config: {
          platform: 'web',
          bundle: {
            overrides: {
              '@amplitude/analytics-types': '2.11.1',
            },
          },
        },
      };
      const parsed = FlowSchema.parse(flow);
      expect(
        parsed.config?.bundle?.overrides?.['@amplitude/analytics-types'],
      ).toBe('2.11.1');
    });

    test('validates complete setup with packages at flow.config level', () => {
      const setup = {
        version: 4,
        flows: {
          prod: {
            config: {
              platform: 'web',
              settings: { windowCollector: 'tracker' },
              bundle: {
                packages: {
                  '@walkeros/collector': {
                    version: '2.0.0',
                    imports: ['startFlow'],
                  },
                  '@walkeros/web-source-browser': {
                    version: '^2.0.0',
                    imports: ['sourceBrowser'],
                  },
                  '@walkeros/web-destination-gtag': {
                    imports: ['destinationGtag'],
                  },
                },
              },
            },
          },
        },
      };
      expect(() => JsonSchema.parse(setup)).not.toThrow();
    });
  });

  describe('Platform Validation', () => {
    test('config with web platform accepts free-form settings', () => {
      const flow = {
        config: {
          platform: 'web',
          settings: { windowCollector: 'customCollector' },
        },
      };
      const parsed = FlowSchema.parse(flow);
      expect(parsed.config?.settings?.windowCollector).toBe('customCollector');
    });

    test.each([
      'walkerOS',
      'walkerCollector',
      '_w$1',
      '$var.collector',
      '$env.COLLECTOR_GLOBAL:walkerOS',
      'walker_$env.BRAND',
    ])('settings.windowCollector accepts %s', (windowCollector) => {
      const result = FlowSchema.safeParse({
        config: { platform: 'web', settings: { windowCollector } },
      });
      expect(result.success).toBe(true);
    });

    test.each([
      'walker-os',
      '1walker',
      "x'];alert(1);//",
      '$secret.GLOBAL',
      '',
      42,
    ])('settings.windowCollector rejects %p', (windowCollector) => {
      const result = FlowSchema.safeParse({
        config: { platform: 'web', settings: { windowCollector } },
      });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual([
        'config',
        'settings',
        'windowCollector',
      ]);
    });

    test.each(['elb', 'elbLayer', 'location', '__proto__', 'window', 'top'])(
      'settings.windowCollector rejects the reserved global %s',
      (windowCollector) => {
        const result = FlowSchema.safeParse({
          config: { platform: 'web', settings: { windowCollector } },
        });
        expect(result.success).toBe(false);
        expect(result.error?.issues[0]?.path).toEqual([
          'config',
          'settings',
          'windowCollector',
        ]);
      },
    );

    test('config with server platform accepts free-form settings', () => {
      const flow = {
        config: { platform: 'server', settings: { extra: 'value' } },
      };
      expect(() => FlowSchema.parse(flow)).not.toThrow();
    });

    test('config requires platform to be web or server', () => {
      expect(() => FlowSchema.parse({ config: { platform: 'edge' } })).toThrow(
        z.ZodError,
      );
    });

    test('config.url is optional but must be non-empty when present', () => {
      expect(() =>
        FlowSchema.parse({
          config: { platform: 'web', url: 'https://example.com/collect' },
        }),
      ).not.toThrow();
      expect(() =>
        FlowSchema.parse({ config: { platform: 'web', url: '' } }),
      ).toThrow(z.ZodError);
    });
  });
});

// ========================================
// getFlowSettings Tests
// ========================================

describe('getFlowSettings', () => {
  describe('code resolution from package', () => {
    test('does not set code if package not in packages config', () => {
      const setup: Flow.Json = {
        version: 4,
        flows: {
          default: {
            config: {
              platform: 'server',
              bundle: { packages: {} }, // Empty packages
            },
            sources: {
              http: {
                package: '@walkeros/server-source-express',
                config: {},
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.sources?.http.code).toBeUndefined();
    });

    test('does not auto-write code when only package is provided', () => {
      const setup: Flow.Json = {
        version: 4,
        flows: {
          default: {
            config: {
              platform: 'server',
              bundle: {
                packages: {
                  '@walkeros/server-source-express': {
                    version: 'latest',
                  },
                },
              },
            },
            sources: {
              http: {
                package: '@walkeros/server-source-express',
                config: {},
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      // Default-import is handled by the bundler from `package` alone — no
      // synthetic string is written into `code`.
      expect(config.sources?.http.code).toBeUndefined();
      expect(config.sources?.http.package).toBe(
        '@walkeros/server-source-express',
      );
    });

    test('does not auto-write code across multiple sources and destinations', () => {
      const setup: Flow.Json = {
        version: 4,
        flows: {
          default: {
            config: {
              platform: 'server',
              bundle: {
                packages: {
                  '@walkeros/server-source-express': {},
                  '@walkeros/destination-demo': {},
                  '@walkeros/server-destination-gcp': {},
                },
              },
            },
            sources: {
              http: {
                package: '@walkeros/server-source-express',
                config: {},
              },
            },
            destinations: {
              demo: {
                package: '@walkeros/destination-demo',
                config: {},
              },
              bigquery: {
                package: '@walkeros/server-destination-gcp',
                config: {},
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.sources?.http.code).toBeUndefined();
      expect(config.destinations?.demo.code).toBeUndefined();
      expect(config.destinations?.bigquery.code).toBeUndefined();
    });
  });

  describe('flow selection', () => {
    test('auto-selects single flow', () => {
      const setup: Flow.Json = {
        version: 4,
        flows: {
          default: { config: { platform: 'web' } },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.config?.platform).toBe('web');
    });

    test('throws for multiple flows without name', () => {
      const setup: Flow.Json = {
        version: 4,
        flows: {
          prod: { config: { platform: 'web' } },
          stage: { config: { platform: 'web' } },
        },
      };
      expect(() => getFlowSettings(setup)).toThrow('Multiple flows found');
    });

    test('selects named flow', () => {
      const setup: Flow.Json = {
        version: 4,
        flows: {
          prod: { config: { platform: 'web' } },
          stage: { config: { platform: 'server' } },
        },
      };
      const config = getFlowSettings(setup, 'stage');
      expect(config.config?.platform).toBe('server');
    });
  });
});

// ========================================
// Pattern Resolution Tests ($var, $env)
// ========================================

describe('Pattern Resolution', () => {
  describe('$var.name - Variable References', () => {
    test('resolves $var.name to variable value', () => {
      const setup: Flow.Json = {
        version: 4,
        variables: {
          measurementId: 'G-TEST123',
        },
        flows: {
          default: {
            config: { platform: 'web' },
            destinations: {
              gtag: {
                package: '@walkeros/web-destination-gtag',
                config: {
                  id: '$var.measurementId',
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.destinations?.gtag.config).toEqual({
        id: 'G-TEST123',
      });
    });

    test('resolves multiple $var references in same string', () => {
      const setup: Flow.Json = {
        version: 4,
        variables: {
          host: 'api.example.com',
          version: 'v2',
        },
        flows: {
          default: {
            config: { platform: 'web' },
            destinations: {
              api: {
                package: '@walkeros/api',
                config: {
                  endpoint: 'https://$var.host/$var.version/collect',
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.destinations?.api.config).toEqual({
        endpoint: 'https://api.example.com/v2/collect',
      });
    });

    test('throws for missing variable', () => {
      const setup: Flow.Json = {
        version: 4,
        flows: {
          default: {
            config: { platform: 'web' },
            destinations: {
              test: {
                package: '@walkeros/test',
                config: {
                  value: '$var.nonExistent',
                },
              },
            },
          },
        },
      };
      expect(() => getFlowSettings(setup)).toThrow(
        'Variable "nonExistent" not found',
      );
    });

    test('variable cascade: destination level overrides setup level', () => {
      const setup: Flow.Json = {
        version: 4,
        variables: {
          id: 'setup-id',
        },
        flows: {
          default: {
            config: { platform: 'web' },
            variables: {
              id: 'config-id',
            },
            destinations: {
              test: {
                package: '@walkeros/test',
                variables: {
                  id: 'destination-id',
                },
                config: {
                  value: '$var.id',
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.destinations?.test.config).toEqual({
        value: 'destination-id',
      });
    });

    test('converts number variables to strings', () => {
      const setup: Flow.Json = {
        version: 4,
        variables: {
          port: 8080,
        },
        flows: {
          default: {
            config: { platform: 'web' },
            destinations: {
              test: {
                package: '@walkeros/test',
                config: {
                  url: 'http://localhost:$var.port',
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.destinations?.test.config).toEqual({
        url: 'http://localhost:8080',
      });
    });
  });

  describe('$env.NAME - Environment Variable References', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      process.env = { ...originalEnv };
    });

    afterEach(() => {
      process.env = originalEnv;
    });

    test('resolves $env.NAME from the env map', () => {
      const setup: Flow.Json = {
        version: 4,
        flows: {
          default: {
            config: { platform: 'web' },
            destinations: {
              gtag: {
                package: '@walkeros/web-destination-gtag',
                config: {
                  id: '$env.GA4_ID',
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup, undefined, {
        env: { GA4_ID: 'G-ENV123' },
      });
      expect(config.destinations?.gtag.config).toEqual({
        id: 'G-ENV123',
      });
    });

    test('uses default value when env var not set', () => {
      const setup: Flow.Json = {
        version: 4,
        flows: {
          default: {
            config: { platform: 'web' },
            destinations: {
              test: {
                package: '@walkeros/test',
                config: {
                  value: '$env.MISSING_VAR:default-value',
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup, undefined, { env: {} });
      expect(config.destinations?.test.config).toEqual({
        value: 'default-value',
      });
    });

    test('throws when env var missing and no default', () => {
      const setup: Flow.Json = {
        version: 4,
        flows: {
          default: {
            config: { platform: 'web' },
            destinations: {
              test: {
                package: '@walkeros/test',
                config: {
                  value: '$env.REQUIRED_VAR',
                },
              },
            },
          },
        },
      };
      expect(() => getFlowSettings(setup, undefined, { env: {} })).toThrow(
        'Environment variable "REQUIRED_VAR" not found and no default provided',
      );
    });

    test('env var takes precedence over default when set', () => {
      const setup: Flow.Json = {
        version: 4,
        flows: {
          default: {
            config: { platform: 'web' },
            destinations: {
              test: {
                package: '@walkeros/test',
                config: {
                  value: '$env.MY_VAR:default-value',
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup, undefined, {
        env: { MY_VAR: 'from-env' },
      });
      expect(config.destinations?.test.config).toEqual({
        value: 'from-env',
      });
    });

    test('never reads process.env when no env map is given', () => {
      process.env.WALKEROS_PROBE = 'x';
      const setup = (value: string): Flow.Json => ({
        version: 4,
        flows: {
          default: {
            config: { platform: 'web' },
            destinations: {
              test: { package: '@walkeros/test', config: { value } },
            },
          },
        },
      });
      let caught: unknown;
      try {
        getFlowSettings(setup('$env.WALKEROS_PROBE'));
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(FlowReferenceError);
      expect(caught).toMatchObject({
        code: 'MISSING_ENV',
        reference: 'WALKEROS_PROBE',
      });
      expect(
        getFlowSettings(setup('$env.WALKEROS_PROBE:d')).destinations?.test
          .config,
      ).toEqual({ value: 'd' });
    });

    test('an explicit env map is the only source, never process.env', () => {
      process.env.AMBIENT_SECRET = 'leaked';
      const setup: Flow.Json = {
        version: 4,
        flows: {
          default: {
            config: { platform: 'web' },
            destinations: {
              test: {
                package: '@walkeros/test',
                config: {
                  id: '$env.GA4_ID',
                  fallback: '$env.AMBIENT_SECRET:none',
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup, undefined, {
        env: { GA4_ID: 'G-DECLARED' },
      });
      expect(config.destinations?.test.config).toEqual({
        id: 'G-DECLARED',
        fallback: 'none',
      });
      expect(() =>
        getFlowSettings(
          {
            version: 4,
            flows: {
              default: {
                config: { platform: 'web' },
                destinations: {
                  test: {
                    package: '@walkeros/test',
                    config: { value: '$env.AMBIENT_SECRET' },
                  },
                },
              },
            },
          },
          undefined,
          { env: {} },
        ),
      ).toThrow('Environment variable "AMBIENT_SECRET" not found');
    });
  });

  describe('Combined Patterns', () => {
    test('uses $var as default value for $env when env not set', () => {
      const setup: Flow.Json = {
        version: 4,
        variables: {
          ga4Default: 'G-FALLBACK123',
        },
        flows: {
          default: {
            config: { platform: 'web' },
            destinations: {
              gtag: {
                package: '@walkeros/web-destination-gtag',
                config: {
                  measurementId: '$env.GA4_ID:$var.ga4Default',
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup, undefined, { env: {} });
      expect(config.destinations?.gtag.config).toEqual({
        measurementId: 'G-FALLBACK123',
      });
    });

    test('env value takes precedence over $var default', () => {
      const setup: Flow.Json = {
        version: 4,
        variables: {
          ga4Default: 'G-FALLBACK123',
        },
        flows: {
          default: {
            config: { platform: 'web' },
            destinations: {
              gtag: {
                package: '@walkeros/web-destination-gtag',
                config: {
                  measurementId: '$env.GA4_ID:$var.ga4Default',
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup, undefined, {
        env: { GA4_ID: 'G-FROM-ENV' },
      });
      expect(config.destinations?.gtag.config).toEqual({
        measurementId: 'G-FROM-ENV',
      });
    });
  });

  describe('transformer pattern resolution', () => {
    test('resolves $var in transformer config', () => {
      const setup: Flow.Json = {
        version: 4,
        variables: { apiUrl: 'https://api.example.com' },
        flows: {
          default: {
            config: { platform: 'web' },
            transformers: {
              enricher: {
                package: '@walkeros/transformer-enricher',
                config: {
                  settings: { url: '$var.apiUrl' },
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.transformers?.enricher?.config).toEqual({
        settings: { url: 'https://api.example.com' },
      });
    });

    test('resolves $var with object value in transformer config', () => {
      const setup: Flow.Json = {
        version: 4,
        variables: {
          fpRule: {
            match: { key: 'method', operator: 'eq', value: 'GET' },
            ttl: 300,
          },
        },
        flows: {
          default: {
            config: { platform: 'server' },
            transformers: {
              fp: {
                package: '@walkeros/server-transformer-fingerprint',
                config: {
                  settings: { rules: ['$var.fpRule'] },
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.transformers?.fp?.config).toEqual({
        settings: {
          rules: [
            {
              match: { key: 'method', operator: 'eq', value: 'GET' },
              ttl: 300,
            },
          ],
        },
      });
    });

    test('resolves $env in transformer config (deferred)', () => {
      const setup: Flow.Json = {
        version: 4,
        flows: {
          default: {
            config: { platform: 'server' },
            transformers: {
              fp: {
                package: '@walkeros/server-transformer-fingerprint',
                config: {
                  settings: { secret: '$env.API_SECRET:default_secret' },
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup, undefined, {
        deferred: true,
      });
      expect(config.transformers?.fp?.config).toEqual({
        settings: { secret: '__WALKEROS_ENV:API_SECRET:default_secret' },
      });
    });

    test('transformer-level variables override flow variables', () => {
      const setup: Flow.Json = {
        version: 4,
        variables: { ttl: '300' },
        flows: {
          default: {
            config: { platform: 'server' },
            transformers: {
              fp: {
                package: '@walkeros/server-transformer-fingerprint',
                variables: { ttl: '600' },
                config: {
                  settings: { ttl: '$var.ttl' },
                },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.transformers?.fp?.config).toEqual({
        settings: { ttl: '600' },
      });
    });
  });

  describe('env pattern resolution', () => {
    test('resolves $var in source env', () => {
      const setup: Flow.Json = {
        version: 4,
        variables: { storeRef: 'myStore' },
        flows: {
          default: {
            config: { platform: 'web' },
            sources: {
              browser: {
                package: '@walkeros/web-source-browser',
                config: {},
                env: { custom: '$var.storeRef' },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.sources?.browser?.env).toEqual({ custom: 'myStore' });
    });

    test('resolves $var in transformer env', () => {
      const setup: Flow.Json = {
        version: 4,
        variables: { storeRef: 'myStore' },
        flows: {
          default: {
            config: { platform: 'web' },
            transformers: {
              fp: {
                package: '@walkeros/server-transformer-fingerprint',
                config: {},
                env: { custom: '$var.storeRef' },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.transformers?.fp?.env).toEqual({ custom: 'myStore' });
    });

    test('resolves $var in destination env', () => {
      const setup: Flow.Json = {
        version: 4,
        variables: { storeRef: 'myStore' },
        flows: {
          default: {
            config: { platform: 'web' },
            destinations: {
              api: {
                package: '@walkeros/web-destination-api',
                config: {},
                env: { custom: '$var.storeRef' },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.destinations?.api?.env).toEqual({ custom: 'myStore' });
    });

    test('resolves $var in store env', () => {
      const setup: Flow.Json = {
        version: 4,
        variables: { region: 'eu-west-1' },
        flows: {
          default: {
            config: { platform: 'server' },
            stores: {
              cache: {
                package: '@walkeros/server-store-fs',
                config: {},
                env: { region: '$var.region' },
              },
            },
          },
        },
      };
      const config = getFlowSettings(setup);
      expect(config.stores?.cache?.env).toEqual({ region: 'eu-west-1' });
    });
  });
});

// ========================================
// Deferred Env Resolution Tests
// ========================================

describe('deferred env resolution', () => {
  const makeSetup = (collector: Record<string, unknown>) => ({
    version: 4 as const,
    flows: {
      test: {
        config: { platform: 'server' as const },
        collector,
        destinations: {},
      },
    },
  });

  it('returns __WALKEROS_ENV: marker instead of resolving $env when deferred', () => {
    const setup = makeSetup({ url: 'https://api.example.com/$env.API_KEY' });
    const config = getFlowSettings(setup, 'test', { deferred: true });
    expect(config.collector).toEqual({
      url: 'https://api.example.com/__WALKEROS_ENV:API_KEY',
    });
  });

  it('returns marker with default value notation', () => {
    const setup = makeSetup({ host: '$env.HOST:localhost' });
    const config = getFlowSettings(setup, 'test', { deferred: true });
    expect(config.collector).toEqual({
      host: '__WALKEROS_ENV:HOST:localhost',
    });
  });

  it('preserves colon in default values (e.g. URLs)', () => {
    const setup = makeSetup({
      url: '$env.REDIS_URL:redis://localhost:6379',
    });
    const config = getFlowSettings(setup, 'test', { deferred: true });
    expect(config.collector).toEqual({
      url: '__WALKEROS_ENV:REDIS_URL:redis://localhost:6379',
    });
  });

  it('resolves $env normally when deferred is false', () => {
    const setup = makeSetup({ key: '$env.TEST_SECRET' });
    const config = getFlowSettings(setup, 'test', {
      deferred: false,
      env: { TEST_SECRET: 'hunter2' },
    });
    expect(config.collector).toEqual({ key: 'hunter2' });
  });
});

describe('deferred secret resolution', () => {
  const makeSetup = (collector: Record<string, unknown>) => ({
    version: 4 as const,
    flows: {
      test: {
        config: { platform: 'server' as const },
        collector,
        destinations: {},
      },
    },
  });

  it('returns __WALKEROS_SECRET: marker for $secret.NAME when deferred', () => {
    const setup = makeSetup({
      credentials: '$secret.GCP_SERVICE_ACCOUNT',
    });
    const config = getFlowSettings(setup, 'test', { deferred: true });
    expect(config.collector).toEqual({
      credentials: '__WALKEROS_SECRET:GCP_SERVICE_ACCOUNT',
    });
  });

  it('throws for $secret.NAME when not deferred (web path)', () => {
    process.env.GCP_SERVICE_ACCOUNT = 'should-never-be-read';
    const setup = makeSetup({ credentials: '$secret.GCP_SERVICE_ACCOUNT' });
    expect(() => getFlowSettings(setup, 'test', { deferred: false })).toThrow(
      'GCP_SERVICE_ACCOUNT',
    );
    delete process.env.GCP_SERVICE_ACCOUNT;
  });

  it('throws a key-only message that never includes a secret value', () => {
    process.env.GCP_SERVICE_ACCOUNT = 'super-secret-value';
    const setup = makeSetup({ credentials: '$secret.GCP_SERVICE_ACCOUNT' });
    let message = '';
    try {
      getFlowSettings(setup, 'test', { deferred: false });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('GCP_SERVICE_ACCOUNT');
    expect(message).not.toContain('super-secret-value');
    delete process.env.GCP_SERVICE_ACCOUNT;
  });

  it('leaves non-$secret strings unaffected', () => {
    const setup = makeSetup({ url: 'https://api.example.com/path' });
    const config = getFlowSettings(setup, 'test', { deferred: true });
    expect(config.collector).toEqual({
      url: 'https://api.example.com/path',
    });
  });
});

// ========================================
// getPlatform Tests
// ========================================

describe('getPlatform', () => {
  test('returns web for web config', () => {
    expect(getPlatform({ config: { platform: 'web' } })).toBe('web');
  });

  test('returns server for server config', () => {
    expect(getPlatform({ config: { platform: 'server' } })).toBe('server');
  });

  test('throws for config without platform', () => {
    expect(() => getPlatform({})).toThrow(
      'Flow must have config.platform set to "web" or "server"',
    );
  });
});

// ========================================
// packageNameToVariable Tests
// ========================================

describe('packageNameToVariable', () => {
  test('converts scoped package names to valid variable names', () => {
    expect(packageNameToVariable('@walkeros/server-destination-api')).toBe(
      '_walkerosServerDestinationApi',
    );
  });

  test('converts unscoped package names', () => {
    expect(packageNameToVariable('lodash')).toBe('lodash');
  });

  test('handles multiple hyphens and slashes', () => {
    expect(packageNameToVariable('@custom/my-helper')).toBe('_customMyHelper');
    expect(packageNameToVariable('@scope/package-name-test')).toBe(
      '_scopePackageNameTest',
    );
  });

  test('handles package names with numbers', () => {
    expect(packageNameToVariable('@walkeros/web-destination-gtag')).toBe(
      '_walkerosWebDestinationGtag',
    );
  });
});

// ========================================
// Default-import behavior — no synthetic code write
// ========================================

describe('package-only steps — no synthetic code write', () => {
  test('does not auto-write code when only package is provided', () => {
    const setup: Flow.Json = {
      version: 4,
      flows: {
        default: {
          config: {
            platform: 'server',
            bundle: {
              packages: {
                '@walkeros/server-destination-api': {}, // No imports specified
              },
            },
          },
          destinations: {
            api: {
              package: '@walkeros/server-destination-api',
              config: {},
            },
          },
        },
      },
    };
    const config = getFlowSettings(setup);
    // Default-import is handled at bundle time from `package` alone.
    expect(config.destinations?.api.code).toBeUndefined();
  });

  test('preserves explicit inline code when provided', () => {
    const inlineCode = { push: '$code:(event) => event' };
    const setup: Flow.Json = {
      version: 4,
      flows: {
        default: {
          config: {
            platform: 'server',
            bundle: {
              packages: {
                '@walkeros/server-destination-api': {},
              },
            },
          },
          destinations: {
            api: {
              package: '@walkeros/server-destination-api',
              code: inlineCode, // Explicit inline code should be preserved
              config: {},
            },
          },
        },
      },
    };
    const config = getFlowSettings(setup);
    expect(config.destinations?.api.code).toEqual(inlineCode);
  });

  test('preserves explicit inline code for custom destinations', () => {
    const inlineCode = { push: '$code:(event) => ({ ...event, bq: true })' };
    const setup: Flow.Json = {
      version: 4,
      flows: {
        default: {
          config: {
            platform: 'server',
            bundle: {
              packages: {
                '@walkeros/server-destination-gcp': {},
              },
            },
          },
          destinations: {
            bq: {
              package: '@walkeros/server-destination-gcp',
              code: inlineCode,
              config: {},
            },
          },
        },
      },
    };
    const config = getFlowSettings(setup);
    expect(config.destinations?.bq.code).toEqual(inlineCode);
  });

  test('does not auto-write code for multiple destinations with same package', () => {
    const setup: Flow.Json = {
      version: 4,
      flows: {
        default: {
          config: {
            platform: 'web',
            bundle: {
              packages: {
                '@walkeros/web-destination-api': {},
              },
            },
          },
          destinations: {
            api1: {
              package: '@walkeros/web-destination-api',
              config: { endpoint: 'https://api1.example.com' },
            },
            api2: {
              package: '@walkeros/web-destination-api',
              config: { endpoint: 'https://api2.example.com' },
            },
          },
        },
      },
    };
    const config = getFlowSettings(setup);
    expect(config.destinations?.api1.code).toBeUndefined();
    expect(config.destinations?.api2.code).toBeUndefined();
  });
});

describe('$contract edge cases', () => {
  test('$var aliasing works with $contract', () => {
    const setup: Flow.Json = {
      version: 4,
      contract: {
        web: {
          schema: {
            type: 'object',
            properties: {
              globals: { required: ['country'] },
              consent: { required: ['analytics'] },
            },
          },
          events: {
            product: { view: { properties: { data: { required: ['id'] } } } },
          },
        },
      },
      variables: {
        c: '$contract.web',
      },
      flows: {
        default: {
          config: { platform: 'web' },
          sources: {
            test: {
              config: {
                globals: '$var.c.schema.properties.globals',
                consent: '$var.c.schema.properties.consent',
              },
            },
          },
        },
      },
    };
    const config = getFlowSettings(setup);
    expect(config.sources?.test?.config).toEqual({
      globals: { required: ['country'] },
      consent: { required: ['analytics'] },
    });
  });

  test('$contract works in destinations', () => {
    const setup: Flow.Json = {
      version: 4,
      contract: {
        web: {
          schema: {
            type: 'object',
            properties: { consent: { required: ['analytics'] } },
          },
        },
      },
      flows: {
        default: {
          config: { platform: 'web' },
          destinations: {
            api: {
              config: {
                consent: '$contract.web.schema.properties.consent',
              },
            },
          },
        },
      },
    };
    const config = getFlowSettings(setup);
    expect(config.destinations?.api?.config).toEqual({
      consent: { required: ['analytics'] },
    });
  });

  test('$contract works in transformers', () => {
    const setup: Flow.Json = {
      version: 4,
      contract: {
        web: {
          events: {
            product: { view: { properties: { data: { required: ['id'] } } } },
          },
        },
      },
      flows: {
        default: {
          config: { platform: 'web' },
          transformers: {
            validator: {
              config: { events: '$contract.web.events' },
            },
          },
        },
      },
    };
    const config = getFlowSettings(setup);
    expect(config.transformers?.validator?.config).toEqual({
      events: {
        product: { view: { properties: { data: { required: ['id'] } } } },
      },
    });
  });

  test('$contract.web resolves inside transformer config.settings.contract', () => {
    const setup: Flow.Json = {
      version: 4,
      contract: {
        web: {
          events: {
            page: { view: { required: ['data'] } },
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
                settings: {
                  contract: ['$contract.web', { type: 'object' }],
                },
              },
            },
          },
        },
      },
    };
    const config = getFlowSettings(setup);

    // The whole-string `$contract.web` resolves to the RESOLVED ContractRule
    // (wildcards expanded, NOT the literal string), and the inline sibling
    // passes through untouched.
    expect(config.transformers?.validate?.config).toEqual({
      settings: {
        contract: [
          { events: { page: { view: { required: ['data'] } } } },
          { type: 'object' },
        ],
      },
    });
  });
});

describe('$contract reference resolution', () => {
  test('resolves $contract.name.section', () => {
    const setup: Flow.Json = {
      version: 4,
      contract: {
        web: {
          schema: {
            type: 'object',
            properties: {
              globals: { required: ['country'] },
              consent: { required: ['analytics'] },
            },
          },
        },
      },
      flows: {
        default: {
          config: { platform: 'web' },
          sources: {
            cmp: {
              config: {
                consent: '$contract.web.schema.properties.consent',
              },
            },
          },
        },
      },
    };
    const config = getFlowSettings(setup);
    expect(config.sources?.cmp?.config).toEqual({
      consent: { required: ['analytics'] },
    });
  });

  test('resolves $contract.name for whole contract', () => {
    const setup: Flow.Json = {
      version: 4,
      contract: {
        web: {
          schema: {
            type: 'object',
            properties: { globals: { required: ['country'] } },
          },
        },
      },
      flows: {
        default: {
          config: { platform: 'web' },
          sources: {
            test: { config: { c: '$contract.web' } },
          },
        },
      },
    };
    const config = getFlowSettings(setup);
    expect(config.sources?.test?.config).toEqual({
      c: {
        schema: {
          type: 'object',
          properties: { globals: { required: ['country'] } },
        },
      },
    });
  });

  test('resolves $contract.name.events.entity.action', () => {
    const setup: Flow.Json = {
      version: 4,
      contract: {
        web: {
          events: {
            product: {
              '*': { properties: { data: { required: ['id'] } } },
              add: { properties: { data: { required: ['qty'] } } },
            },
          },
        },
      },
      flows: {
        default: {
          config: { platform: 'web' },
          sources: {
            test: { config: { schema: '$contract.web.events.product.add' } },
          },
        },
      },
    };
    const config = getFlowSettings(setup);
    // Wildcards should be expanded: add has both id and qty
    expect(config.sources?.test?.config).toEqual({
      schema: { properties: { data: { required: ['id', 'qty'] } } },
    });
  });

  test('resolves extend before path resolution', () => {
    const setup: Flow.Json = {
      version: 4,
      contract: {
        default: {
          schema: {
            type: 'object',
            properties: { consent: { required: ['analytics'] } },
          },
        },
        web: { extend: 'default', events: { product: { view: {} } } },
      },
      flows: {
        default: {
          config: { platform: 'web' },
          sources: {
            cmp: {
              config: { consent: '$contract.web.schema.properties.consent' },
            },
          },
        },
      },
    };
    const config = getFlowSettings(setup);
    // web inherits consent from default
    expect(config.sources?.cmp?.config).toEqual({
      consent: { required: ['analytics'] },
    });
  });

  test('throws for missing contract name', () => {
    const setup: Flow.Json = {
      version: 4,
      contract: { web: { events: {} } },
      flows: {
        default: {
          config: { platform: 'web' },
          sources: {
            test: { config: { c: '$contract.server.events' } },
          },
        },
      },
    };
    expect(() => getFlowSettings(setup)).toThrow(/server/);
  });

  test('$contract stays as string when no contract exists', () => {
    const setup: Flow.Json = {
      version: 4,
      flows: {
        default: {
          config: { platform: 'web' },
          sources: {
            test: { config: { c: '$contract.web.events' } },
          },
        },
      },
    };
    const config = getFlowSettings(setup);
    expect(config.sources?.test?.config).toEqual({
      c: '$contract.web.events',
    });
  });

  test('supports $var inside contracts', () => {
    const setup: Flow.Json = {
      version: 4,
      variables: {
        idSchema: { required: ['id'], properties: { id: { type: 'string' } } },
      },
      contract: {
        web: {
          events: {
            product: {
              '*': { properties: { data: '$var.idSchema' } },
            },
          },
        },
      },
      flows: {
        default: {
          config: { platform: 'web' },
          sources: {
            test: {
              config: { schema: '$contract.web.events.product.*' },
            },
          },
        },
      },
    };
    const config = getFlowSettings(setup);
    expect(config.sources?.test?.config).toEqual({
      schema: {
        properties: {
          data: {
            required: ['id'],
            properties: { id: { type: 'string' } },
          },
        },
      },
    });
  });
});

describe('getFlowContract', () => {
  const product = { id: { type: 'string' }, price: { type: 'number' } };
  const config: Flow.Json = {
    version: 4,
    variables: { idSchema: { properties: {} }, note: 'Shop' },
    contract: {
      default: {
        description: '$var.note',
        events: { product: { '*': { properties: { data: '$var.idSchema' } } } },
      },
      shop: {
        extend: 'default',
        events: { product: { view: { description: 'A product' } } },
      },
    },
    flows: {
      web: {
        config: { platform: 'web' },
        variables: { idSchema: { properties: product } },
        destinations: {
          api: { config: { settings: { key: '$secret.KEY' } } },
        },
      },
      server: { config: { platform: 'server' } },
    },
  };

  test('declares the keys a flow variable holds, through extend and wildcards', () => {
    const rules = getFlowContract(config, 'web');
    expect(rules?.default.description).toBe('Shop');
    expect(rules?.shop.events?.product.view).toEqual({
      properties: { data: { properties: product } },
    });

    const shapes = emptyShapes();
    addEventShape(shapes, {
      name: 'product view',
      data: { id: 'a', price: '9' },
    });
    const { events } = compareInventory({ rule: rules?.shop }, shapes);
    expect(events[0].keys.map(({ path, facts }) => [path, facts])).toEqual([
      ['data', ['untyped']],
      ['data.id', []],
      ['data.price', ['types-differ']],
    ]);
  });

  test('keeps annotations on request', () => {
    const rules = getFlowContract(config, 'web', { stripAnnotations: false });
    expect(rules?.shop.events?.product.view.description).toBe('A product');
  });

  test('selects the flow as getFlowSettings does', () => {
    expect(() => getFlowContract(config)).toThrow('Multiple flows found');
    expect(() => getFlowContract(config, 'app')).toThrow('not found');
    expect(
      getFlowContract({ version: 4, flows: { web: config.flows.web } }),
    ).toBeUndefined();
  });
});

describe('$flow references', () => {
  test('resolves $flow.X.url to sibling config.url', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        server: {
          config: {
            platform: 'server',
            url: 'https://api.example.com/collect',
          },
        },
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
    };
    const web = getFlowSettings(config, 'web');
    expect(web.destinations?.api.config).toEqual({
      settings: { url: 'https://api.example.com/collect' },
    });
  });

  test('resolves $flow.X.settings.Y deep path', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        server: {
          config: { platform: 'server', settings: { region: 'eu-central-1' } },
        },
        web: {
          config: { platform: 'web' },
          destinations: {
            api: {
              config: { settings: { region: '$flow.server.settings.region' } },
            },
          },
        },
      },
    };
    const web = getFlowSettings(config, 'web');
    expect(web.destinations?.api.config).toEqual({
      settings: { region: 'eu-central-1' },
    });
  });

  test('resolves $env inside referenced flow before $flow resolves', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        server: { config: { platform: 'server', url: '$env.SERVER_URL' } },
        web: {
          config: { platform: 'web' },
          destinations: {
            api: { config: { settings: { url: '$flow.server.url' } } },
          },
        },
      },
    };
    const web = getFlowSettings(config, 'web', {
      env: { SERVER_URL: 'https://prod.example.com/collect' },
    });
    expect(web.destinations?.api.config).toEqual({
      settings: { url: 'https://prod.example.com/collect' },
    });
  });

  test('resolves a flow name with a hyphen', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        'tracking-server': {
          config: { platform: 'server', url: 'https://collect.example.com' },
        },
        web: {
          config: { platform: 'web' },
          destinations: {
            api: {
              config: { settings: { url: '$flow.tracking-server.url' } },
            },
          },
        },
      },
    };
    const web = getFlowSettings(config, 'web');
    expect(web.destinations?.api.config).toEqual({
      settings: { url: 'https://collect.example.com' },
    });
  });

  test('throws on unknown flow name', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        web: {
          config: { platform: 'web' },
          destinations: {
            api: { config: { settings: { url: '$flow.nope.url' } } },
          },
        },
      },
    };
    expect(() => getFlowSettings(config, 'web')).toThrow(
      /Flow "nope" not found/,
    );
  });

  test('throws on missing key in referenced config', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        server: { config: { platform: 'server' } },
        web: {
          config: { platform: 'web' },
          destinations: {
            api: { config: { settings: { url: '$flow.server.url' } } },
          },
        },
      },
    };
    expect(() => getFlowSettings(config, 'web')).toThrow(/url/);
  });

  test('treats an empty value as unresolved, as soft mode does', () => {
    const config: Flow.Json = {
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
              config: { settings: { region: '$flow.server.settings.region' } },
            },
          },
        },
      },
    };
    expect(() => getFlowSettings(config, 'web')).toThrow(
      '$flow.server.settings.region is empty. Set flows.server.config.settings.region.',
    );
  });

  test('detects cycles', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        a: {
          config: { platform: 'web', settings: { x: '$flow.b.settings.y' } },
        },
        b: {
          config: { platform: 'server', settings: { y: '$flow.a.settings.x' } },
        },
      },
    };
    expect(() => getFlowSettings(config, 'a')).toThrow(
      /Cyclic \$flow reference/,
    );
  });

  test('detects 3-flow cycles (a -> b -> c -> a)', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        a: {
          config: { platform: 'web', settings: { x: '$flow.b.settings.y' } },
        },
        b: {
          config: { platform: 'server', settings: { y: '$flow.c.settings.z' } },
        },
        c: {
          config: { platform: 'web', settings: { z: '$flow.a.settings.x' } },
        },
      },
    };
    expect(() => getFlowSettings(config, 'a')).toThrow(
      /Cyclic \$flow reference/,
    );
    // The chain message should mention all three flows in order.
    try {
      getFlowSettings(config, 'a');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      expect(msg).toMatch(/a/);
      expect(msg).toMatch(/b/);
      expect(msg).toMatch(/c/);
    }
  });

  test('soft mode collects warnings instead of throwing for missing key', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        server: { config: { platform: 'server' } }, // no url
        web: {
          config: { platform: 'web' },
          destinations: {
            api: { config: { settings: { url: '$flow.server.url' } } },
          },
        },
      },
    };
    const warnings: string[] = [];
    const web = getFlowSettings(config, 'web', {
      strictFlowRefs: false,
      onWarning: (msg) => warnings.push(msg),
    });
    expect(warnings).toEqual([
      '$flow.server.url is empty. Set flows.server.config.url.',
    ]);
    // Resolved value remains the original $flow string in soft mode
    expect(web.destinations?.api.config).toEqual({
      settings: { url: '$flow.server.url' },
    });
  });

  test('soft mode still throws on cycles (cycles are author bugs)', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        a: {
          config: { platform: 'web', settings: { x: '$flow.b.settings.y' } },
        },
        b: {
          config: { platform: 'server', settings: { y: '$flow.a.settings.x' } },
        },
      },
    };
    expect(() =>
      getFlowSettings(config, 'a', {
        strictFlowRefs: false,
        onWarning: () => {},
      }),
    ).toThrow(/Cyclic \$flow reference/);
  });
});

describe('flow component schemas accept setup', () => {
  test.each([
    ['DestinationSchema', DestinationSchema],
    ['SourceSchema', SourceSchema],
    ['StoreSchema', StoreSchema],
  ] as const)('%s accepts setup: true', (_, schema) => {
    const result = schema.safeParse({
      package: '@walkeros/x',
      config: { setup: true },
    });
    expect(result.success).toBe(true);
  });

  test.each([
    ['DestinationSchema', DestinationSchema],
    ['SourceSchema', SourceSchema],
    ['StoreSchema', StoreSchema],
  ] as const)('%s accepts setup: object', (_, schema) => {
    const result = schema.safeParse({
      package: '@walkeros/x',
      config: { setup: { foo: 1 } },
    });
    expect(result.success).toBe(true);
  });

  test.each([
    ['DestinationSchema', DestinationSchema],
    ['SourceSchema', SourceSchema],
    ['StoreSchema', StoreSchema],
  ] as const)('%s rejects setup: <number>', (_, schema) => {
    const result = schema.safeParse({
      package: '@walkeros/x',
      config: { setup: 42 },
    });
    expect(result.success).toBe(false);
  });
});

describe('$var unified resolver', () => {
  it('whole-string $var returns native scalar type', () => {
    const config: Flow.Json = {
      version: 4,
      variables: { id: 'G-1', port: 8080, enabled: true },
      flows: {
        default: {
          config: {
            platform: 'web',
            settings: { a: '$var.id', b: '$var.port', c: '$var.enabled' },
          },
        },
      },
    };
    const flow = getFlowSettings(config);
    expect(flow.config?.settings).toEqual({ a: 'G-1', b: 8080, c: true });
  });

  it('whole-string $var returns native object/array type', () => {
    const config: Flow.Json = {
      version: 4,
      variables: { mapping: { map: { id: 'data.id' } }, list: [1, 2, 3] },
      flows: {
        default: {
          config: {
            platform: 'web',
            settings: { m: '$var.mapping', l: '$var.list' },
          },
        },
      },
    };
    const flow = getFlowSettings(config);
    expect(flow.config?.settings).toEqual({
      m: { map: { id: 'data.id' } },
      l: [1, 2, 3],
    });
  });

  it('whole-string $var with deep path walks nested object', () => {
    const config: Flow.Json = {
      version: 4,
      variables: { api: { v2: { url: 'https://x' } } },
      flows: {
        default: {
          config: {
            platform: 'web',
            settings: { url: '$var.api.v2.url' },
          },
        },
      },
    };
    const flow = getFlowSettings(config);
    expect(flow.config?.settings?.url).toBe('https://x');
  });

  it('inline $var substitutes scalar mid-string', () => {
    const config: Flow.Json = {
      version: 4,
      variables: { host: 'a.io', version: 'v2' },
      flows: {
        default: {
          config: {
            platform: 'web',
            settings: { url: 'https://$var.host/$var.version/c' },
          },
        },
      },
    };
    const flow = getFlowSettings(config);
    expect(flow.config?.settings?.url).toBe('https://a.io/v2/c');
  });

  it('inline $var supports deep paths', () => {
    const config: Flow.Json = {
      version: 4,
      variables: { api: { version: 'v3' } },
      flows: {
        default: {
          config: {
            platform: 'web',
            settings: { url: 'https://x/$var.api.version/y' },
          },
        },
      },
    };
    const flow = getFlowSettings(config);
    expect(flow.config?.settings?.url).toBe('https://x/v3/y');
  });

  it('inline $var throws on non-scalar', () => {
    const config: Flow.Json = {
      version: 4,
      variables: { obj: { a: 1 } },
      flows: {
        default: {
          config: {
            platform: 'web',
            settings: { x: 'prefix-$var.obj' },
          },
        },
      },
    };
    expect(() => getFlowSettings(config)).toThrow(
      /Variable "obj" resolves to non-scalar \(object\)/,
    );
  });

  it('missing $var throws with clean message', () => {
    const config: Flow.Json = {
      version: 4,
      variables: {},
      flows: {
        default: {
          config: {
            platform: 'web',
            settings: { x: '$var.nope' },
          },
        },
      },
    };
    expect(() => getFlowSettings(config)).toThrow(/Variable "nope" not found/);
  });

  it('deep-path miss reuses walkPath error', () => {
    const config: Flow.Json = {
      version: 4,
      variables: { api: { v2: {} } },
      flows: {
        default: {
          config: {
            platform: 'web',
            settings: { x: '$var.api.v2.missing' },
          },
        },
      },
    };
    expect(() => getFlowSettings(config)).toThrow(
      /Path "v2\.missing" not found in "\$var\.api"/,
    );
  });

  it('variable referencing another variable resolves recursively', () => {
    const config: Flow.Json = {
      version: 4,
      variables: { base: 'https://x', url: '$var.base/api' },
      flows: {
        default: {
          config: {
            platform: 'web',
            settings: { u: '$var.url' },
          },
        },
      },
    };
    const flow = getFlowSettings(config);
    expect(flow.config?.settings?.u).toBe('https://x/api');
  });

  it('cycle in variables throws', () => {
    const config: Flow.Json = {
      version: 4,
      variables: { a: '$var.b', b: '$var.a' },
      flows: {
        default: {
          config: {
            platform: 'web',
            settings: { x: '$var.a' },
          },
        },
      },
    };
    expect(() => getFlowSettings(config)).toThrow(/Cyclic \$var reference/);
  });

  it('variable containing $env resolves at use', () => {
    const config: Flow.Json = {
      version: 4,
      variables: { token: '$env.TEST_VAR' },
      flows: {
        default: {
          config: {
            platform: 'web',
            settings: { t: '$var.token' },
          },
        },
      },
    };
    const flow = getFlowSettings(config, undefined, {
      env: { TEST_VAR: 'envvalue' },
    });
    expect(flow.config?.settings?.t).toBe('envvalue');
  });

  it('step-level object variable shadows root-level scalar', () => {
    const config: Flow.Json = {
      version: 4,
      variables: { x: 'root' },
      flows: {
        default: {
          config: { platform: 'web' },
          destinations: {
            d: {
              variables: { x: { nested: true } },
              config: { v: '$var.x' },
            },
          },
        },
      },
    };
    const flow = getFlowSettings(config);
    expect(flow.destinations?.d.config).toEqual({ v: { nested: true } });
  });
});

// ========================================
// $env-in-credentials Resolution Tests
// Locks the "no change needed" claim: resolvePatterns recurses the whole
// config tree, so config.credentials (string or nested object) resolves like
// any other field, on destinations, stores, and sources.
// ========================================

describe('getFlowSettings resolves $env inside config.credentials', () => {
  const env = {
    SA: '{"client_email":"svc@example.com"}',
    PK: 'private-key-value',
  };

  it('resolves a string config.credentials on a destination', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        default: {
          config: { platform: 'server' },
          destinations: {
            d: { config: { credentials: '$env.SA' } },
          },
        },
      },
    };
    const flow = getFlowSettings(config, undefined, { env });
    expect(flow.destinations?.d.config).toEqual({
      credentials: '{"client_email":"svc@example.com"}',
    });
  });

  it('resolves a string config.credentials on a store', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        default: {
          config: { platform: 'server' },
          stores: {
            s: { config: { credentials: '$env.SA' } },
          },
        },
      },
    };
    const flow = getFlowSettings(config, undefined, { env });
    expect(flow.stores?.s.config).toEqual({
      credentials: '{"client_email":"svc@example.com"}',
    });
  });

  it('resolves a nested object config.credentials on a source', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        default: {
          config: { platform: 'server' },
          sources: {
            src: {
              config: { credentials: { private_key: '$env.PK' } },
            },
          },
        },
      },
    };
    const flow = getFlowSettings(config, undefined, { env });
    expect(flow.sources?.src.config).toEqual({
      credentials: { private_key: 'private-key-value' },
    });
  });

  it('resolves a nested object config.credentials on a destination', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        default: {
          config: { platform: 'server' },
          destinations: {
            d: {
              config: {
                credentials: {
                  client_email: '$env.SA',
                  private_key: '$env.PK',
                },
              },
            },
          },
        },
      },
    };
    const flow = getFlowSettings(config, undefined, { env });
    expect(flow.destinations?.d.config).toEqual({
      credentials: {
        client_email: '{"client_email":"svc@example.com"}',
        private_key: 'private-key-value',
      },
    });
  });
});

describe('reference cycles throw a typed FlowCycleError', () => {
  function thrown(run: () => unknown): unknown {
    try {
      run();
    } catch (error) {
      return error;
    }
    return undefined;
  }

  it('a $flow cycle between two flows has code FLOW_CYCLE and its chain', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        a: {
          config: { platform: 'web', settings: { x: '$flow.b.settings.y' } },
        },
        b: {
          config: { platform: 'server', settings: { y: '$flow.a.settings.x' } },
        },
      },
    };
    const error = thrown(() => getFlowSettings(config, 'a'));
    expect(error).toBeInstanceOf(FlowCycleError);
    expect(error).toMatchObject({ code: 'FLOW_CYCLE', chain: ['a', 'b', 'a'] });
  });

  it('a step reading its own flow config is a FLOW_CYCLE', () => {
    const config: Flow.Json = {
      version: 4,
      flows: {
        a: {
          config: { platform: 'server', url: 'https://a.test' },
          destinations: {
            api: { package: 'x', config: { settings: { url: '$flow.a.url' } } },
          },
        },
      },
    };
    expect(thrown(() => getFlowSettings(config, 'a'))).toMatchObject({
      code: 'FLOW_CYCLE',
    });
  });

  it.each([
    ['whole value', '$var.a'],
    ['inline', 'x-$var.a'],
  ])('a $var cycle (%s) has code VAR_CYCLE', (_label, value) => {
    const config: Flow.Json = {
      version: 4,
      variables: { a: '$var.b', b: '$var.a' },
      flows: {
        default: { config: { platform: 'web', settings: { x: value } } },
      },
    };
    const error = thrown(() => getFlowSettings(config));
    expect(error).toBeInstanceOf(FlowCycleError);
    expect(error).toMatchObject({ code: 'VAR_CYCLE' });
  });
});
