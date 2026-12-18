/**
 * Integration Test: every step example of every recipe simulates through its
 * flow to its `out`, on the vendor packages' mock envs.
 *
 * - Each flow with examples is bundled ONCE from the monorepo's packages,
 *   injected in memory; the recipe files stay free of paths and versions.
 * - An example's own settings reach its step through `data`, no rebundle.
 * - `RECORD=1` writes each actual out into its file instead of comparing.
 */

import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import type { Flow } from '@walkeros/core';
import { recipes } from '@walkeros/core/dev';
import { validateFlowConfig } from '../../../config/validators.js';
import { createCLILogger } from '../../../core/cli-logger.js';
import { secretNames } from '../../../core/known-secrets.js';
import {
  localPackageDir,
  withLocalPackages,
} from '../../helpers/local-packages.js';
import {
  bundleExampleFlow,
  collectExampleCases,
  exampleKey,
  isRecordMode,
  normalize,
  pinClock,
  recordOuts,
  simulateExampleCase,
  type ExampleKey,
  type PrebuiltBundle,
} from '../../helpers/simulate-examples.js';

const recipesDir = path.join(localPackageDir('@walkeros/core'), 'recipes');
const flowFile = (id: string) => path.join(recipesDir, id, 'flow.json');

/**
 * Each secret a recipe names gets a fixed test value, set here rather than
 * read from the shell, so a run passes or fails alike locally and in CI. A
 * package whose minimal example fixes the value keeps it, so the recorded outs
 * show what the package's own examples show.
 */
const FROM_MINIMAL: Record<string, string> = { GA4_API_SECRET: 's3cr3t' };
const testSecret = (name: string) => FROM_MINIMAL[name] ?? `test-${name}`;

const files = new Map(
  recipes.map(({ id }) => [
    id,
    validateFlowConfig(fs.readJSONSync(flowFile(id))),
  ]),
);
const cases = [...files].flatMap(([id, file]) =>
  Object.keys(file.flows).flatMap((flowName) =>
    collectExampleCases(file, flowName).map(
      (c) => [`${id} ${exampleKey(flowName, c)}`, id, flowName, c] as const,
    ),
  ),
);

describe('recipes', () => {
  const savedEnv: Record<string, string | undefined> = {};
  let tmpDir: string;
  const configs = new Map<string, Flow.Json>();
  const bundles = new Map<string, PrebuiltBundle>();
  const recorded = new Map<string, Map<ExampleKey, unknown>>();
  const logger = createCLILogger({ silent: true });

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'recipes-'));
    for (const name of new Set([...files.values()].flatMap(secretNames))) {
      savedEnv[name] = process.env[name];
      process.env[name] = testSecret(name);
    }
    for (const [, id, flowName] of cases) {
      if (bundles.has(`${id}/${flowName}`)) continue;
      const file = files.get(id);
      if (!file) throw new Error(`no recipe ${id}`);
      const config = configs.get(id) ?? withLocalPackages(file);
      configs.set(id, config);
      bundles.set(
        `${id}/${flowName}`,
        await bundleExampleFlow(
          config,
          flowFile(id),
          flowName,
          path.join(tmpDir, id),
          logger,
        ),
      );
    }
    pinClock();
  }, 600000);

  afterAll(async () => {
    jest.useRealTimers();
    for (const [name, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await fs.remove(tmpDir);
    if (isRecordMode())
      for (const [id, results] of recorded) recordOuts(flowFile(id), results);
  });

  it.each(cases)(
    '%s simulates to its out',
    async (_name, id, flowName, c) => {
      const bundle = bundles.get(`${id}/${flowName}`);
      const config = configs.get(id);
      if (!bundle || !config) throw new Error(`${id} ${flowName} not bundled`);
      const out = await simulateExampleCase(bundle, config, c);
      if (isRecordMode()) {
        const results = recorded.get(id) ?? new Map<ExampleKey, unknown>();
        results.set(exampleKey(flowName, c), out);
        recorded.set(id, results);
        return;
      }
      expect(normalize(out)).toEqual(normalize(c.example.out));
    },
    60000,
  );
});
