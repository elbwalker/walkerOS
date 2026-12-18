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
import type { Flow, FlowState } from '@walkeros/core';
import { isObject } from '@walkeros/core';
import { validateFlowConfig } from '../../../config/validators.js';
import { simulateTransformer } from '../../../commands/push/index.js';
import { withFlowContext } from '../../../commands/push/flow-context.js';
import { createCLILogger } from '../../../core/cli-logger.js';
import { injectLocalPaths } from '../../helpers/local-packages.js';
import {
  RECORDED_DAY,
  bundleExampleFlow,
  collectExampleCases,
  exampleKey,
  isRecordMode,
  normalize,
  pinClock,
  recordOuts,
  simulateExampleCase,
  toEvent,
  type ExampleCase,
  type ExampleKey,
  type PrebuiltBundle,
} from '../../helpers/simulate-examples.js';

const examplesDir = path.resolve(__dirname, '../../../../examples');
const configPath = path.join(examplesDir, 'flow-complete.json');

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

function loadTestConfig(): Flow.Json {
  const config = validateFlowConfig(fs.readJSONSync(configPath));
  for (const flow of Object.values(config.flows)) injectLocalPaths(flow);
  return config;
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
  const bundles: Record<string, PrebuiltBundle> = {};
  const recorded = new Map<ExampleKey, unknown>();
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
    for (const flowName of Object.keys(config.flows))
      bundles[flowName] = await bundleExampleFlow(
        config,
        configPath,
        flowName,
        tmpDir,
        logger,
      );

    pinClock();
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
    if (isRecordMode()) recordOuts(configPath, recorded);
  });

  /**
   * A web destination runs on its own copy of the web bundle. Simulations
   * share the imported module, and gtag keeps module state (its consent
   * default is set once per module), so a shared bundle would make an out
   * depend on which gtag example ran first.
   */
  const bundleFor = async (
    flowName: string,
    c: ExampleCase,
  ): Promise<PrebuiltBundle> => {
    const shared = bundles[flowName];
    if (flowName !== 'web' || c.stepKind !== 'destination') return shared;
    const copy = path.join(
      path.dirname(shared.path),
      `${c.stepName}-${c.exampleName}.mjs`,
    );
    await fs.copy(shared.path, copy);
    return { ...shared, path: copy };
  };

  const file = validateFlowConfig(fs.readJSONSync(configPath));
  const cases = Object.keys(file.flows).flatMap((flowName) =>
    collectExampleCases(file, flowName).map(
      (c) => [exampleKey(flowName, c), flowName, c] as const,
    ),
  );

  it.each(cases)(
    'step example %s simulates to its out',
    async (id, flowName, c) => {
      const out = await simulateExampleCase(
        await bundleFor(flowName, c),
        config,
        c,
        {
          ingest: INGEST[id],
          consent: SOURCE_CONSENT[id],
          decoder: c.stepName === 'ga4Decode',
        },
      );
      const session = c.stepKind === 'source' && c.stepName === 'session';
      if (isRecordMode()) {
        recorded.set(id, session ? stableSessionIds(out) : out);
        return;
      }
      const actual = session
        ? stableSessionIds(normalize(out))
        : normalize(out);
      const expected = normalize(c.example.out);
      if (c.stepName === 'ga4Decode')
        expect(withoutReceiveTime(actual)).toEqual(
          withoutReceiveTime(expected),
        );
      else expect(actual).toEqual(expected);
    },
    60000,
  );

  it('rotates the fingerprint: the same request on two days, two hashes', async () => {
    const id = 'server.transformers.fingerprint.cookielessId';
    const example = cases.find(([key]) => key === id)?.[2];
    if (!example) throw new Error('fingerprint example missing');
    const hashOn = async (day: string): Promise<unknown> => {
      jest.setSystemTime(new Date(day));
      const result = await simulateTransformer(
        config,
        toEvent(example.example.in),
        {
          flow: 'server',
          bundlePath: bundles.server.path,
          silent: true,
          transformerId: 'fingerprint',
          ingest: INGEST[id],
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
        { esmPath: bundles.server.path, platform: 'server', logger },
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
        { esmPath: bundles.server.path, platform: 'server', logger },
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
        { esmPath: bundles.web.path, platform: 'web', logger },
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
        { esmPath: bundles.server.path, platform: 'server', logger },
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
