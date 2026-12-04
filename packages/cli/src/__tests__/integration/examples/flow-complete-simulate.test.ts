/**
 * Integration Test: every step example of the canonical flow file simulates
 * to its `out`, and the cross-request behaviours hold at runtime.
 *
 * - Each flow is bundled ONCE (skipWrapper), every example simulates against
 *   that prebuilt bundle (pattern: ../simulate/prebuilt-bundle.test.ts).
 * - The committed file stays path-free: local monorepo package paths are
 *   injected in memory only.
 * - Every simulation runs destinations on their packages' mock envs
 *   (Pub/Sub, BigQuery, Data Manager). The customers store is an fs store
 *   over the committed demo data (CUSTOMERS_DIR).
 */

import fs from 'fs-extra';
import http from 'http';
import os from 'os';
import path from 'path';
import { generateKeyPairSync } from 'crypto';
import type { Flow, FlowState, Simulation } from '@walkeros/core';
import { isObject } from '@walkeros/core';
import { bundleCore } from '../../../commands/bundle/bundler.js';
import { loadBundleConfig } from '../../../config/loader.js';
import { validateFlowConfig } from '../../../config/validators.js';
import {
  simulateDestination,
  simulateSource,
  simulateTransformer,
} from '../../../commands/push/index.js';
import { withFlowContext } from '../../../commands/push/flow-context.js';
import { createCLILogger } from '../../../core/cli-logger.js';
import { toPrintable } from '../../../core/to-printable.js';
import { injectLocalPaths } from '../../helpers/local-packages.js';

const examplesDir = path.resolve(__dirname, '../../../../examples');
const configPath = path.join(examplesDir, 'flow-complete.json');

/**
 * The fingerprint rotates daily (UTC windows from `new Date()`), so the suite
 * runs on a pinned clock: the day the example outs were recorded.
 */
const RECORDED_DAY = new Date('2026-09-24T12:00:00.000Z');

/** Only Date is faked; timers stay real (bundling, HTTP, polling). */
const PIN_DATE_ONLY: Parameters<typeof jest.useFakeTimers>[0] = {
  doNotFake: [
    'hrtime',
    'nextTick',
    'performance',
    'queueMicrotask',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'requestIdleCallback',
    'cancelIdleCallback',
    'setImmediate',
    'clearImmediate',
    'setInterval',
    'clearInterval',
    'setTimeout',
    'clearTimeout',
  ],
};

/**
 * The GA4 decoder stamps the receive time (sid is the session start, not the
 * event time), so decoded examples are compared without their timestamp.
 */
function withoutReceiveTime(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutReceiveTime);
  if (!isObject(value)) return value;
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === 'timestamp' && typeof item === 'number') {
      result[key] = 'receive-time';
    } else result[key] = withoutReceiveTime(item);
  }
  return result;
}

const CHROME = {
  ip: '203.0.113.42',
  path: '/collect',
  method: 'POST',
  origin: 'https://www.example.com',
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  acceptLanguage: 'en-GB,en;q=0.9',
};

/**
 * Request context per example. A step example has no `ingest` field, so the
 * request the express source would have read lives here.
 */
const INGEST: Record<string, Record<string, unknown>> = {
  'server.transformers.fingerprint.cookielessId': CHROME,
  'server.transformers.bot.human': CHROME,
  'server.transformers.bot.curl': {
    ip: CHROME.ip,
    path: CHROME.path,
    method: CHROME.method,
    origin: CHROME.origin,
    userAgent: 'curl/8.5.0',
  },
  'server.destinations.meta.purchase': CHROME,
  'server.destinations.piwikpro.orderWithGoal': CHROME,
  'server.destinations.datamanager.conversionWithGclid': CHROME,
  'server.destinations.pubsub.everyEvent': CHROME,
};

/**
 * The collector's starting consent per source example: a consent-gated
 * source (the session source) waits for it. A step example has no consent
 * field, so it lives here.
 */
const SOURCE_CONSENT: Record<string, Record<string, boolean>> = {
  'web.sources.session.marketingSession': { functional: true },
};

type Kind = 'sources' | 'transformers' | 'destinations';

/** Waits until `done` holds, a bounded number of rounds. */
async function until(done: () => boolean): Promise<void> {
  for (let round = 0; !done() && round < 500; round++)
    await new Promise((resolve) => setTimeout(resolve, 10));
}

/**
 * Serves the HTTP handler of the source that exposes one (express) on a free
 * port, as the deploy wrapper does.
 */
async function serve(
  sources: unknown,
): Promise<{ url: string; close: () => Promise<void> }> {
  const handler: unknown = isObject(sources)
    ? Object.values(sources)
        .map((source) => (isObject(source) ? source.httpHandler : undefined))
        .find((candidate) => typeof candidate === 'function')
    : undefined;
  if (typeof handler !== 'function') throw new Error('no httpHandler');
  const server = http.createServer((req, res) => {
    handler(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

interface Case {
  id: string;
  flow: string;
  kind: Kind;
  step: string;
  name: string;
  example: Flow.StepExample;
}

function loadTestConfig(): Flow.Json {
  const config = validateFlowConfig(fs.readJSONSync(configPath));
  for (const flow of Object.values(config.flows)) injectLocalPaths(flow);
  return config;
}

function collectCases(config: Flow.Json): Case[] {
  const cases: Case[] = [];
  for (const [flowName, flow] of Object.entries(config.flows)) {
    const kinds: [Kind, Record<string, { examples?: Flow.StepExamples }>][] = [
      ['sources', flow.sources ?? {}],
      ['transformers', flow.transformers ?? {}],
      ['destinations', flow.destinations ?? {}],
    ];
    for (const [kind, steps] of kinds) {
      for (const [step, def] of Object.entries(steps)) {
        for (const [name, example] of Object.entries(def.examples ?? {})) {
          const id = `${flowName}.${kind}.${step}.${name}`;
          cases.push({ id, flow: flowName, kind, step, name, example });
        }
      }
    }
  }
  return cases;
}

/**
 * Outs record the walkerOS version they ran with, as the default
 * `source.release` and Piwik PRO's `ts_v`; a release build stamps its own
 * version, so both compare as one placeholder.
 */
const VERSION = '<walkerOS version>';
const TS_V = /(\bts_v=)[^&"]+/g;

/**
 * Comparable form of an out: JSON strings inside effects are parsed, the
 * per-run random `trace` is dropped, and the walkerOS version is replaced.
 */
function normalize(value: unknown): unknown {
  if (typeof value === 'string') {
    if (!/^[[{]/.test(value)) return value.replace(TS_V, `$1${VERSION}`);
    try {
      const parsed: unknown = JSON.parse(value);
      return normalize(parsed);
    } catch {
      return value;
    }
  }
  if (Array.isArray(value)) return value.map(normalize);
  if (isObject(value)) {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === 'trace') continue;
      result[key] =
        key === 'release' && isObject(item)
          ? Object.fromEntries(Object.keys(item).map((k) => [k, VERSION]))
          : normalize(item);
    }
    return result;
  }
  return value;
}

/**
 * The session source mints random session and device ids. They are read from
 * the case's recorded `walker session` call and written as the ids the rest of
 * the file uses, so the example teaches one continuous visitor.
 */
function stableSessionIds(out: unknown): unknown {
  const ids = new Map<string, string>();
  const entries: unknown[] = Array.isArray(out) ? out : [];
  for (const entry of entries) {
    if (!Array.isArray(entry) || entry[0] !== 'elb' || entry[1] !== 'session')
      continue;
    const data: unknown = entry[2];
    if (!isObject(data)) continue;
    if (typeof data.id === 'string') ids.set(data.id, 's3ss10n');
    if (typeof data.device === 'string') ids.set(data.device, 'd3v1c3');
  }
  const replace = (value: unknown): unknown => {
    if (typeof value === 'string') return ids.get(value) ?? value;
    if (Array.isArray(value)) return value.map(replace);
    if (!isObject(value)) return value;
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value))
      result[key] = replace(item);
    return result;
  };
  return replace(out);
}

/**
 * The effects a source simulation produced for one example: its own walker
 * commands (recorded as `elb` calls), then the events it emitted.
 */
function sourceOut(result: Simulation.Result, c: Case): Flow.StepOut {
  const commands: Flow.StepOut = result.calls
    .filter((call) => call.fn === 'elb')
    .map((call) => ['elb', ...call.args]);
  // Only the simulated source runs. Of its events keep the ones its trigger
  // fired: a browser source's own load page view is not the example's.
  let events = result.events;
  const trigger = c.example.trigger?.type;
  if (trigger && events.some((event) => event.trigger === trigger))
    events = events.filter((event) => event.trigger === trigger);
  return [
    ...commands,
    ...events.map((event): Flow.StepOut[number] => {
      const { id, ...rest } = event;
      return ['elb', rest];
    }),
  ];
}

function transformerOut(result: Simulation.Result): Flow.StepOut {
  if (result.events.length === 0) return [['return', false]];
  return result.events.map((event) => ['return', { event }]);
}

/**
 * Recorded vendor calls, in the printable form `push --simulate --json`
 * shows (a Buffer becomes its UTF-8 text).
 */
function destinationOut(result: Simulation.Result): Flow.StepOut {
  return result.calls.map((call) => [
    call.fn,
    ...call.args.map((arg) => toPrintable(arg)),
  ]);
}

function isConsent(value: unknown): value is Record<string, boolean> {
  return (
    isObject(value) &&
    Object.values(value).every((granted) => typeof granted === 'boolean')
  );
}

function toEvent(value: unknown): Record<string, unknown> {
  if (!isObject(value)) throw new Error('example in is not an event');
  return value;
}

/** The stand-in web bundle the assets store serves as walker.js. */
const WALKER_JS = 'console.log("walker.js");';

/** Every variable the suite sets; each is restored afterwards. */
const TEST_ENV = [
  'GCP_SA',
  'ASSETS_DIR',
  'FINGERPRINT_SALT',
  'META_ACCESS_TOKEN',
  'EMAIL_SALT',
  'CUSTOMERS_DIR',
] as const;

describe('flow-complete.json', () => {
  const savedEnv: Record<string, string | undefined> = {};
  let tmpDir: string;
  let config: Flow.Json;
  const bundles: Record<string, string> = {};
  const logger = createCLILogger({ silent: true });

  beforeAll(async () => {
    tmpDir = path.join(os.tmpdir(), `flow-complete-${Date.now()}`);
    await fs.outputFile(path.join(tmpDir, 'assets', 'walker.js'), WALKER_JS);
    // The committed product records, so the lookup route serves the bytes
    // the artifact ships.
    await fs.copy(
      path.join(examplesDir, 'shared', 'products'),
      path.join(tmpDir, 'assets', 'products'),
    );

    // Dummy, syntactically valid service account: the flows only read it.
    const { privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    for (const name of TEST_ENV) savedEnv[name] = process.env[name];
    process.env.GCP_SA = JSON.stringify({
      type: 'service_account',
      project_id: 'demo-project',
      client_email: 'walkeros@demo-project.iam.gserviceaccount.com',
      private_key: privateKey,
    });
    process.env.ASSETS_DIR = path.join(tmpDir, 'assets');
    process.env.FINGERPRINT_SALT = 'flow-complete-test-salt';
    process.env.META_ACCESS_TOKEN = 'meta-access-token';
    process.env.EMAIL_SALT = 'flow-complete-email-salt';
    // The customers basePath is relative to the working directory; the
    // test's working directory is the package, so point it at the demo data.
    process.env.CUSTOMERS_DIR = path.join(examplesDir, 'customers');

    config = loadTestConfig();
    for (const flowName of Object.keys(config.flows)) {
      const { flowSettings, buildOptions } = loadBundleConfig(config, {
        configPath,
        flowName,
      });
      const output = path.join(tmpDir, flowName, `${flowName}.mjs`);
      buildOptions.output = output;
      buildOptions.skipWrapper = true;
      buildOptions.format = 'esm';
      buildOptions.cache = false;
      buildOptions.minify = false;
      await bundleCore(flowSettings, buildOptions, logger);
      bundles[flowName] = output;
    }

    jest.useFakeTimers({ ...PIN_DATE_ONLY, now: RECORDED_DAY });
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  }, 600000);

  afterAll(async () => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    // Put back what the environment held before the suite.
    for (const [name, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await fs.remove(tmpDir);
  });

  /**
   * A web destination runs on its own copy of the web bundle. Simulations
   * share the imported module, and gtag keeps module state (its consent
   * default is set once per module), so a shared bundle would make an out
   * depend on which gtag example ran first.
   */
  const bundleFor = async (c: Case): Promise<string> => {
    const shared = bundles[c.flow];
    if (c.flow !== 'web' || c.kind !== 'destinations') return shared;
    const copy = path.join(path.dirname(shared), `${c.step}-${c.name}.mjs`);
    await fs.copy(shared, copy);
    return copy;
  };

  const cases = collectCases(validateFlowConfig(fs.readJSONSync(configPath)));

  it.each(cases.map((c) => [c.id, c] as const))(
    'step example %s simulates to its out',
    async (id, c) => {
      const bundlePath = await bundleFor(c);
      const base = { flow: c.flow, bundlePath, silent: true };
      let out: Flow.StepOut;
      if (c.kind === 'sources') {
        const result = await simulateSource(
          config,
          { content: c.example.in, trigger: c.example.trigger },
          { ...base, sourceId: c.step, consent: SOURCE_CONSENT[id] },
        );
        expect(result.error).toBeUndefined();
        out = sourceOut(result, c);
      } else if (c.kind === 'transformers') {
        // A decoder example's `in` is the request (ingest), not an event.
        const decoder = c.step === 'ga4Decode';
        const result = await simulateTransformer(
          config,
          decoder ? {} : toEvent(c.example.in),
          {
            ...base,
            transformerId: c.step,
            ingest: decoder ? toEvent(c.example.in) : INGEST[id],
          },
        );
        expect(result.error).toBeUndefined();
        out = transformerOut(result);
      } else {
        // A destination that requires consent starts from the event's own
        // consent, else from everything granted. Others start without, as
        // their outs were recorded: seeded consent reaches a Consent Mode
        // destination as a gtag consent update. A command example runs as
        // its command.
        const input = toEvent(c.example.in);
        const destConfig = config.flows[c.flow]?.destinations?.[c.step]?.config;
        const requires =
          isObject(destConfig) &&
          Array.isArray(destConfig.require) &&
          destConfig.require.length > 0;
        const result = await simulateDestination(config, input, {
          ...base,
          destinationId: c.step,
          ingest: INGEST[id],
          command: c.example.command,
          consent: !requires
            ? undefined
            : isConsent(input.consent)
              ? input.consent
              : { functional: true, marketing: true },
        });
        expect(result.error).toBeUndefined();
        out = destinationOut(result);
      }
      const actual =
        c.kind === 'sources' && c.step === 'session'
          ? stableSessionIds(normalize(out))
          : normalize(out);
      const expected = normalize(c.example.out);
      if (c.step === 'ga4Decode')
        expect(withoutReceiveTime(actual)).toEqual(
          withoutReceiveTime(expected),
        );
      else expect(actual).toEqual(expected);
    },
    60000,
  );

  it('rotates the fingerprint: the same request on two days, two hashes', async () => {
    const example = cases.find(
      (c) => c.id === 'server.transformers.fingerprint.cookielessId',
    );
    if (!example) throw new Error('fingerprint example missing');
    const hashOn = async (day: string): Promise<unknown> => {
      jest.setSystemTime(new Date(day));
      const result = await simulateTransformer(
        config,
        toEvent(example.example.in),
        {
          flow: 'server',
          bundlePath: bundles.server,
          silent: true,
          transformerId: 'fingerprint',
          ingest: INGEST[example.id],
        },
      );
      expect(result.error).toBeUndefined();
      const event = result.events[0];
      return isObject(event) && isObject(event.user)
        ? event.user.hash
        : undefined;
    };
    try {
      const first = await hashOn('2026-09-24T12:00:00.000Z');
      const second = await hashOn('2026-09-25T12:00:00.000Z');
      expect(first).toMatch(/^[0-9a-f]{16}$/);
      expect(second).toMatch(/^[0-9a-f]{16}$/);
      expect(second).not.toBe(first);
      // Within one UTC day the hash is stable.
      expect(await hashOn('2026-09-24T23:59:00.000Z')).toBe(first);
    } finally {
      jest.setSystemTime(RECORDED_DAY);
    }
  }, 60000);

  describe('server flow over HTTP', () => {
    const headers = {
      'content-type': 'application/json',
      'user-agent': CHROME.userAgent,
      'accept-language': CHROME.acceptLanguage,
      origin: CHROME.origin,
    };
    const base = {
      consent: { functional: true, marketing: true },
      globals: { language: 'en' },
      user: { device: 'd3v1c3', session: 's3ss10n', id: 'cust-42' },
      source: {
        type: 'browser',
        platform: 'web',
        url: 'https://www.example.com/checkout/thanks',
      },
      timestamp: 1700000000000,
      trigger: 'load',
    };
    const order = (id: string, orderId: string, email: string) => ({
      ...base,
      user: { ...base.user, email },
      id,
      name: 'order complete',
      entity: 'order',
      action: 'complete',
      data: { id: orderId, value: 129.9, currency: 'EUR' },
      nested: [
        {
          entity: 'product',
          data: { id: 'SKU-1', name: 'Trail Runner', price: 129.9 },
        },
      ],
    });
    const sessionStart = {
      ...base,
      id: 'ev-session',
      name: 'session start',
      entity: 'session',
      action: 'start',
      data: {
        id: 's3ss10n',
        isNew: true,
        count: 1,
        marketing: true,
        gclid: 'gclid-abc123',
      },
    };

    it('dedups resends, restores the session, pseudonymises email for Pub/Sub, decodes only the sub-site GA4, sends an order to Meta once and serves walker.js', async () => {
      const seen: Record<string, unknown>[] = [];
      const metaBodies: unknown[] = [];

      // withFlowContext turns a throw inside the callback (a failed expect
      // included) into { success: false, error }, so the result is checked.
      const result = await withFlowContext(
        { esmPath: bundles.server, platform: 'server', logger },
        async (module) => {
          const flowConfig = module.wireConfig(module.__configData);
          // The runner owns the port; the test mounts the handler itself.
          delete flowConfig.sources.express.config.settings.port;
          const destinations = flowConfig.destinations;
          // No GCP in the test: Data Manager and Piwik PRO leave, and a spy
          // replaces the Pub/Sub code but keeps its before route, so it sees
          // exactly what the topic would get.
          delete destinations.datamanager;
          delete destinations.piwikpro;
          destinations.meta.config.env = {
            sendServer: async (_url: string, body: string) => {
              metaBodies.push(JSON.parse(body));
              return { ok: true, data: { events_received: 1 } };
            },
          };
          destinations.pubsub.code = {
            type: 'spy',
            config: {},
            push: (event: Record<string, unknown>) => {
              seen.push(event);
            },
          };

          const flow = await module.startFlow(flowConfig);
          const { url, close } = await serve(flow.collector.sources);
          const post = (body: unknown) =>
            fetch(`${url}/collect`, {
              method: 'POST',
              headers,
              body: JSON.stringify(body),
            });
          // POST is async (the response goes out before the pipeline runs),
          // so wait for the spy, a bounded number of rounds.
          const settled = async (count: number) => {
            for (let round = 0; seen.length < count && round < 500; round++)
              await new Promise((resolve) => setTimeout(resolve, 10));
          };

          try {
            await post(sessionStart);
            await settled(1);
            await post(order('ev-order-1', 'ORD-1', 'Jane.Doe@Example.com'));
            await settled(2);
            // Transport resend: same event id, stopped by dedup.
            await post(order('ev-order-1', 'ORD-1', 'Jane.Doe@Example.com'));
            // Thank-you page reload: new event id, same order, the email
            // typed differently (case, spaces).
            await post(order('ev-order-2', 'ORD-1', ' jane.doe@example.com '));
            await settled(3);

            // GA4 hits: the sub-site property is decoded, the main site
            // property is dropped at the route.
            const ga4 = (tid: string, sequence: number) =>
              fetch(
                `${url}/g/collect?v=2&tid=${tid}&_p=p7&_s=${sequence}&cid=cid-9&sid=1700000000&gcs=G111&en=page_view&dl=https%3A%2F%2Fshop.example.org%2F&dt=Sub`,
                { headers },
              );
            await ga4('G-MAINSITE', 1);
            await ga4('G-SUBSITE', 2);
            await settled(4);

            const script = await fetch(`${url}/walker.js`, { headers });
            expect(script.status).toBe(200);
            expect(script.headers.get('content-type')).toContain('javascript');
            expect(script.headers.get('cache-control')).toBe(
              'public, max-age=300',
            );
            expect(script.headers.get('cross-origin-resource-policy')).toBe(
              'same-site',
            );
            expect(await script.text()).toBe(WALKER_JS);

            expect(seen).toHaveLength(4);
            expect(seen.slice(0, 3).map((event) => event.id)).toEqual([
              'ev-session',
              'ev-order-1',
              'ev-order-2',
            ]);
            const decoded = seen[3];
            expect(decoded.source).toMatchObject({ type: 'ga4' });
            expect(decoded.consent).toMatchObject({ functional: true });
            // The hit has no browser language (ul), so the page language
            // falls back to na, and the event passes the contract like any
            // other event.
            expect(decoded.globals).toMatchObject({ language: 'na' });
            expect(decoded.source).toMatchObject({ valid: true });

            // Pub/Sub never sees a clear-text email; events without one
            // pass untouched.
            expect(JSON.stringify(seen)).not.toContain('@');
            expect(seen[0].user).not.toHaveProperty('email');
            for (const event of seen.slice(1, 3))
              expect(event.user).toMatchObject({
                email: expect.stringMatching(/^[0-9a-f]{64}$/),
              });
            // Normalized before hashing: one person, one hash.
            expect(seen[1].user).toEqual(
              expect.objectContaining({
                email: isObject(seen[2].user) ? seen[2].user.email : undefined,
              }),
            );
            const first = seen[1];
            expect(first.data).toMatchObject({
              session: { gclid: 'gclid-abc123' },
            });
            expect(first.user).toMatchObject({ ltv: 420, segment: 'loyal' });
            expect(first.source).toMatchObject({ valid: true });
            expect(metaBodies).toHaveLength(1);
          } finally {
            await close();
            await flow.collector.command('shutdown');
          }
          return { success: true, duration: 0 };
        },
      );
      expect(result.error).toBeUndefined();
      expect(result.success).toBe(true);
    }, 60000);

    it('answers a product lookup with JSON, a missing id or script with 404, and no destination sees either request', async () => {
      const reached: [string, unknown][] = [];
      const walkerJs = path.join(tmpDir, 'assets', 'walker.js');

      const result = await withFlowContext(
        { esmPath: bundles.server, platform: 'server', logger },
        async (module) => {
          const flowConfig = module.wireConfig(module.__configData);
          delete flowConfig.sources.express.config.settings.port;
          // Every destination records what reaches it; before routes stay.
          const destinations: Record<string, { code: unknown }> =
            flowConfig.destinations;
          for (const [id, destination] of Object.entries(destinations)) {
            destination.code = {
              type: 'spy',
              config: {},
              push: (event: Record<string, unknown>) => {
                reached.push([id, event.id]);
              },
            };
          }

          const flow = await module.startFlow(flowConfig);
          const { url, close } = await serve(flow.collector.sources);
          const get = (route: string) => fetch(`${url}${route}`, { headers });

          try {
            // GET waits for the pipeline, so each answer comes after the
            // request's push has finished.
            const product = await get('/demo/products/SKU-1');
            expect(product.status).toBe(200);
            expect(product.headers.get('content-type')).toMatch(
              /^application\/json/,
            );
            expect(await product.json()).toEqual({
              name: 'Trail Runner',
              price: 129.9,
            });

            const missing = await get('/demo/products/SKU-9');
            expect(missing.status).toBe(404);
            expect(missing.headers.get('cache-control')).toBe('no-store');
            expect(await missing.json()).toEqual({
              success: false,
              error: 'Not found',
            });

            const script = await get('/walker.js');
            expect(script.status).toBe(200);
            expect(await script.text()).toBe(WALKER_JS);

            // The script is gone: 404 instead of the tracking pixel.
            await fs.remove(walkerJs);
            try {
              const gone = await get('/walker.js');
              expect(gone.status).toBe(404);
              expect(gone.headers.get('cache-control')).toBe('no-store');
              expect(await gone.json()).toEqual({
                success: false,
                error: 'Not found',
              });
            } finally {
              await fs.outputFile(walkerJs, WALKER_JS);
            }

            // The control: an order after the route requests reaches every
            // destination, and nothing else did.
            await fetch(`${url}/collect`, {
              method: 'POST',
              headers,
              body: JSON.stringify(
                order('ev-after-routes', 'ORD-7', 'jane@example.com'),
              ),
            });
            await until(() => reached.length >= 4);
            // Meta's rule policy sets the event id to the order id.
            expect([...reached].sort()).toEqual([
              ['datamanager', 'ev-after-routes'],
              ['meta', 'ORD-7'],
              ['piwikpro', 'ev-after-routes'],
              ['pubsub', 'ev-after-routes'],
            ]);
          } finally {
            await close();
            await flow.collector.command('shutdown');
          }
          return { success: true, duration: 0 };
        },
      );
      expect(result.error).toBeUndefined();
      expect(result.success).toBe(true);
    }, 60000);
  });

  describe('user.optout', () => {
    /** Collector-level drops (`collector.push` skip records): event id and where. */
    const recordDrops = () => {
      const drops: { eventId: string; at: unknown }[] = [];
      const observer = (state: FlowState): void => {
        if (
          state.stepId === 'collector.push' &&
          state.phase === 'skip' &&
          state.skipReason === 'dropped'
        )
          drops.push({ eventId: state.eventId, at: state.meta?.at });
      };
      return { drops, observer };
    };

    it('an opted-out visitor never gets walker run: no destination starts, even when the CMP re-sends a grant', async () => {
      // The web flow is built with run false and the page sends walker run only
      // for a visitor who has not opted out. One spy without a consent gate
      // stands in for every destination: whatever starts or passes
      // collector.next reaches it.
      let inits = 0;
      const ons: string[] = [];
      const webSeen: Record<string, unknown>[] = [];
      const webDrops = recordDrops();
      const web = await withFlowContext(
        { esmPath: bundles.web, platform: 'web', logger },
        async (module) => {
          const flowConfig = module.wireConfig(module.__configData);
          flowConfig.observers = [webDrops.observer];
          flowConfig.destinations = {
            spy: {
              code: {
                type: 'spy',
                config: {},
                init: () => {
                  inits++;
                },
                on: (type: string) => {
                  ons.push(type);
                },
                push: (event: Record<string, unknown>) => {
                  webSeen.push(event);
                },
              },
            },
          };
          const win: unknown = Reflect.get(globalThis, 'window');
          if (typeof win !== 'object' || win === null)
            throw new Error('no window');
          // The opt-out, then a CMP re-sending its stored grant on that page.
          const elbLayer: unknown[][] = [
            ['walker user', { optout: true }],
            ['walker consent', { functional: true, marketing: true }],
          ];
          Reflect.set(win, 'elbLayer', elbLayer);

          const flow = await module.startFlow(flowConfig);
          try {
            await until(() => flow.collector.consent.marketing === true);
            expect(flow.collector.consent.marketing).toBe(true);
            expect(inits).toBe(0);
            expect(ons).toEqual([]);
            expect(webSeen).toEqual([]);
            expect(webDrops.drops).toEqual([]);

            // The control: a visitor who has not opted out gets walker run.
            elbLayer.push(['walker user', { optout: false }]);
            elbLayer.push(['walker run']);
            // The session source's session start arrives on the same run.
            await until(() =>
              webSeen.some((event) => event.name === 'page view'),
            );
            expect(inits).toBe(1);
            expect(webSeen.map((event) => event.name)).toContain('page view');

            // Mid-page: an opt-out set after walker run stops the next event
            // first in collector.next.
            elbLayer.push(['walker user', { optout: true }]);
            elbLayer.push(['product view', { id: 'SKU-1' }]);
            await until(() => webDrops.drops.length > 0);
            expect(webDrops.drops.map((drop) => drop.at)).toEqual([
              'collector.next',
            ]);
            expect(webSeen.map((event) => event.name)).not.toContain(
              'product view',
            );

            // A later grant on that page still reaches on('consent').
            const consentsBefore = ons.filter(
              (type) => type === 'consent',
            ).length;
            elbLayer.push(['walker consent', { marketing: true }]);
            await until(
              () =>
                ons.filter((type) => type === 'consent').length >
                consentsBefore,
            );
            expect(
              ons.filter((type) => type === 'consent').length,
            ).toBeGreaterThan(consentsBefore);
          } finally {
            await flow.collector.command('shutdown');
          }
          return { success: true, duration: 0 };
        },
      );
      expect(web.error).toBeUndefined();
      expect(web.success).toBe(true);
    }, 60000);

    it('stops an opted-out user first: the server flow keeps the event from dedup and every destination', async () => {
      // Server: one request carries the opted-out order, then the same order
      // (same event id) without the flag, delivered in this order. The control
      // passing dedup proves the opted-out event left no dedup entry.
      const reached: [string, unknown, unknown][] = [];
      const serverDrops = recordDrops();
      const server = await withFlowContext(
        { esmPath: bundles.server, platform: 'server', logger },
        async (module) => {
          const flowConfig = module.wireConfig(module.__configData);
          delete flowConfig.sources.express.config.settings.port;
          flowConfig.observers = [serverDrops.observer];
          // Every destination records what reaches it; before routes stay.
          const destinations: Record<string, { code: unknown }> =
            flowConfig.destinations;
          for (const [id, destination] of Object.entries(destinations)) {
            destination.code = {
              type: 'spy',
              config: {},
              push: (event: Record<string, unknown>) => {
                const user = isObject(event.user) ? event.user : {};
                reached.push([id, event.id, user.optout]);
              },
            };
          }

          const flow = await module.startFlow(flowConfig);
          const { url, close } = await serve(flow.collector.sources);
          const order = (optout: boolean) => ({
            id: 'ev-optout',
            name: 'order complete',
            entity: 'order',
            action: 'complete',
            data: { id: 'ORD-9', value: 129.9, currency: 'EUR' },
            nested: [
              {
                entity: 'product',
                data: { id: 'SKU-1', name: 'Trail Runner', price: 129.9 },
              },
            ],
            consent: { functional: true, marketing: true },
            globals: { language: 'en' },
            user: {
              device: 'd3v1c3',
              session: 's3ss10n',
              id: 'cust-42',
              optout,
            },
            source: {
              type: 'browser',
              platform: 'web',
              url: 'https://www.example.com/checkout/thanks',
            },
            timestamp: 1700000000000,
            trigger: 'load',
          });
          try {
            await fetch(`${url}/collect`, {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'user-agent': CHROME.userAgent,
                'accept-language': CHROME.acceptLanguage,
                origin: CHROME.origin,
              },
              body: JSON.stringify([order(true), order(false)]),
            });
            await until(() => reached.length >= 4);

            expect(serverDrops.drops).toEqual([
              { eventId: 'ev-optout', at: 'source.express.next' },
            ]);
            // Meta's rule policy sets the event id to the order id.
            expect([...reached].sort()).toEqual([
              ['datamanager', 'ev-optout', false],
              ['meta', 'ORD-9', false],
              ['piwikpro', 'ev-optout', false],
              ['pubsub', 'ev-optout', false],
            ]);
          } finally {
            await close();
            await flow.collector.command('shutdown');
          }
          return { success: true, duration: 0 };
        },
      );
      expect(server.error).toBeUndefined();
      expect(server.success).toBe(true);
    }, 60000);
  });
});
