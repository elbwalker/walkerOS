/**
 * A package example with its own settings works when copied: flow_examples
 * lists it with its settings, and flow_simulate on a flow whose destination
 * config is that example applied by core's `applyExample` gives its listed
 * out. No module mocks: the flow bundles the monorepo's built packages.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { Flow } from '@walkeros/core';
import { applyExample } from '@walkeros/core/dev';
import { createLocalRuntime } from '../../runtime/local.js';
import { createFlowExamplesToolSpec } from '../../tools/examples.js';
import { createFlowSimulateToolSpec } from '../../tools/simulate.js';
import { record, rows, structured } from '../support/tool-result.js';

const packagesDir = path.resolve(__dirname, '../../../../..');
const local = (dir: string) => ({ path: path.join(packagesDir, dir) });

/** The settings the package's examples are written against. */
const settings = {
  url: 'https://your_account_name.piwik.pro/',
  appId: 'XXX-XXX-XXX-XXX-XXX',
};

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'simulate-copy-'));
});

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

/**
 * A server flow file with this destination config: a file, so a local path
 * package's examples are read from its directory.
 */
function flowWith(name: string, config: Record<string, unknown>): string {
  const flow: Flow.Json = {
    version: 4,
    flows: {
      default: {
        config: {
          platform: 'server',
          bundle: {
            packages: {
              '@walkeros/collector': local('collector'),
              '@walkeros/core': local('core'),
              '@walkeros/server-core': local('server/core'),
              '@walkeros/server-destination-piwikpro': local(
                'server/destinations/piwikpro',
              ),
            },
          },
        },
        destinations: {
          piwikpro: {
            package: '@walkeros/server-destination-piwikpro',
            config,
          },
        },
      },
    },
  };
  const file = path.join(dir, `${name}.json`);
  fs.writeFileSync(file, JSON.stringify(flow));
  return file;
}

describe('a listed package example, copied into a flow', () => {
  it('simulates to its listed out through flow_simulate', async () => {
    const runtime = createLocalRuntime();
    const listing = await createFlowExamplesToolSpec(runtime).handler({
      configPath: flowWith('run', { settings }),
      step: 'destination.piwikpro',
      full: true,
      includeHidden: true,
    });
    const listed = rows(structured(listing).examples).find(
      (item) => item.exampleName === 'customDimensions',
    );
    if (!listed) throw new Error(`Not listed: ${JSON.stringify(listing)}`);
    expect(listed.hasSettings).toBe(true);

    const own = applyExample(
      { in: listed.in, settings: listed.settings, config: listed.config },
      settings,
    );
    const simulated = await createFlowSimulateToolSpec(runtime).handler({
      configPath: flowWith('copied', {
        ...own.config,
        settings: own.settings,
        mapping: { product: { view: listed.mapping } },
      }),
      step: 'destination.piwikpro',
      event: listed.in,
      verbose: true,
    });

    const result = structured(simulated);
    expect(result.error).toBeUndefined();
    const calls = rows(record(record(result.destinations).piwikpro).payload);
    expect(
      calls.map(({ fn, args }) => [fn, ...(Array.isArray(args) ? args : [])]),
    ).toEqual(listed.out);
  }, 180000);
});
