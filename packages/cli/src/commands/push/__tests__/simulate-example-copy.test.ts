/**
 * A step example with its own settings works when copied into a flow: its
 * `in` through `push --simulate` (simulateDestination), on a flow whose step
 * config is the example applied by core's `applyExample`, gives the out the
 * example runner gives. The flow is bundled against the monorepo packages.
 */

import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import type { Flow } from '@walkeros/core';
import { isObject } from '@walkeros/core';
import { runExamples } from '@walkeros/collector/dev';
import { applyExample } from '@walkeros/core/dev';
import { destinationPiwikPro } from '@walkeros/server-destination-piwikpro';
import { examples } from '@walkeros/server-destination-piwikpro/dev';
import { simulateDestination } from '../index.js';
import { bundleLocalFlow } from './local-bundle.js';

const VERSION = { version: '*' };
const example = examples.step.customDimensions;
const run = { settings: examples.minimal.settings, env: examples.env };

/** A server flow with the example copied into the destination's config. */
function copiedFlow(): Flow.Json {
  const { settings, config } = applyExample(example, run.settings);
  return {
    version: 4,
    flows: {
      default: {
        config: {
          platform: 'server',
          bundle: {
            packages: {
              '@walkeros/collector': VERSION,
              '@walkeros/server-destination-piwikpro': VERSION,
            },
          },
        },
        destinations: {
          piwikpro: {
            package: '@walkeros/server-destination-piwikpro',
            config: {
              ...config,
              settings,
              mapping: { product: { view: example.mapping } },
            },
          },
        },
      },
    },
  };
}

describe('a step example with its own settings, copied into a flow', () => {
  let tmpDir: string;
  let bundlePath: string;
  let config: Flow.Json;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'simulate-copy-'));
    config = copiedFlow();
    bundlePath = await bundleLocalFlow(config, path.join(tmpDir, 'flow.mjs'));
  }, 180000);

  afterAll(async () => {
    await fs.remove(tmpDir);
  });

  it('gives through push --simulate the out the example runner gives', async () => {
    await expect(
      runExamples(
        'destination',
        destinationPiwikPro,
        { customDimensions: example },
        run,
      ),
    ).resolves.toBeUndefined();

    const event = example.in;
    if (!isObject(event)) throw new Error('customDimensions has no event');
    const result = await simulateDestination(config, event, {
      destinationId: 'piwikpro',
      bundlePath,
      silent: true,
    });

    expect(result.error).toBeUndefined();
    expect(result.calls.map(({ fn, args }) => [fn, ...args])).toEqual(
      example.out,
    );
  });
});
