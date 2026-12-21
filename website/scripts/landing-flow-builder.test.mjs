import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { validate } from '@walkeros/cli/validate';

// The home page offers a flow file to copy and shows an agent's changes to
// one. This runs every option and every shown change through walkerOS's own
// validator, against the packages in this repository, so a renamed package, a
// new required setting or a misplaced key fails here, not in a reader's setup.
// Run with tsx: the data is TypeScript.
const ROOT = join(new URL('..', import.meta.url).pathname, '..');
const DATA = `${ROOT}/apps/explorer/src/design/components/viz/data`;
const { FLOW_OPTIONS, FLOW_START, buildFlow, optionKey } = await import(
  `${DATA}/flow-builder.ts`
);
const { HERO_DIFF, RUN_DIFF } = await import(`${DATA}/agent-setup.ts`);

/** The folder of every package in packages/, by name. */
const FOLDERS = new Map(
  readdirSync(join(ROOT, 'packages'), { recursive: true })
    .filter(
      (file) =>
        /(^|\/)package\.json$/.test(file) &&
        !/(^|\/)(node_modules|dist|examples)\//.test(file),
    )
    .map((file) => join(ROOT, 'packages', file))
    .map((file) => [
      JSON.parse(readFileSync(file, 'utf8')).name,
      file.replace(/\/package\.json$/, ''),
    ]),
);

/** Every step of every flow in the file. */
function steps(file) {
  return Object.values(file.flows).flatMap((flow) =>
    ['sources', 'transformers', 'destinations'].flatMap((section) =>
      Object.values(flow[section] ?? {}),
    ),
  );
}

/** The validator's findings for `file`, its packages read from this repository. */
async function findings(file) {
  const local = structuredClone(file);
  for (const flow of Object.values(local.flows))
    flow.config.bundle = {
      packages: Object.fromEntries(
        steps(local).map((step) => [
          step.package,
          { path: FOLDERS.get(step.package) },
        ]),
      ),
    };
  const result = await validate('flow', local, { configDir: ROOT });
  assert.deepEqual(result.details.skipped, [], 'a check did not run');
  return [...result.errors, ...result.warnings].map(
    ({ path, message }) => `${path}: ${message}`,
  );
}

test('every package the builder offers exists, with the export it names', () => {
  for (const option of FLOW_OPTIONS) {
    const folder = FOLDERS.get(option.package);
    assert.ok(folder, `${option.package} is not a package`);
    if (!option.import) continue;
    const index = join(folder, 'src/index.ts');
    assert.ok(existsSync(index), `${option.package} has no src/index.ts`);
    assert.match(
      readFileSync(index, 'utf8'),
      new RegExp(`export \\{[^}]*\\b${option.import}\\b[^}]*\\}`),
      `${option.package} does not export ${option.import}`,
    );
  }
});

// Without its script a vendor's calls wait in a queue forever, and the flow
// still validates. GTM is the exception: its container is usually on the page.
test('a browser destination that leaves its script to the page switches it on', () => {
  const missing = FLOW_OPTIONS.filter((option) => {
    if (option.platform !== 'web' || option.kind !== 'destination')
      return false;
    if (option.step === 'gtm') return false;
    const source = readdirSync(join(FOLDERS.get(option.package), 'src'), {
      recursive: true,
    })
      .filter((file) => /\.ts$/.test(file) && !/__tests__|examples/.test(file))
      .map((file) =>
        readFileSync(join(FOLDERS.get(option.package), 'src', file), 'utf8'),
      )
      .join('\n');
    const optIn =
      /\bloadScript\b/.test(source) && !/loadScript !== false/.test(source);
    return optIn && option.config?.loadScript !== true;
  }).map(optionKey);
  assert.deepEqual(missing, []);
});

for (const platform of ['web', 'server'])
  test(`a ${platform} flow with every option is valid`, async () => {
    const picked = FLOW_OPTIONS.filter(
      (option) => option.platform === platform,
    ).map(optionKey);
    const file = buildFlow({ ...FLOW_START, platform, picked });
    assert.equal(steps(file).length, picked.length);
    assert.deepEqual(await findings(file), []);
  });

/** A shown change as config: its ellipses stand for config left out. */
function shown(lines) {
  const code = lines
    .map((line) => line.code)
    .join('\n')
    .replace(/,?\s*…/g, '');
  return JSON.parse(`{${code}}`).destinations;
}

const SERVER_PACKAGES = {
  ga4: { package: '@walkeros/server-destination-ga4' },
  meta: { package: '@walkeros/server-destination-meta' },
  bigquery: {
    package: '@walkeros/server-destination-gcp',
    import: 'destinationBigQuery',
  },
};

// Settings are among what the ellipses leave out, so only their absence may be
// reported; a key the runtime ignores is an error.
test('the changes the agent demos show are keys walkerOS reads', async () => {
  for (const lines of [HERO_DIFF, RUN_DIFF]) {
    const destinations = Object.fromEntries(
      Object.entries(shown(lines)).map(([name, step]) => [
        name,
        { ...SERVER_PACKAGES[name], ...step },
      ]),
    );
    const found = await findings({
      version: 4,
      flows: { server: { config: { platform: 'server' }, destinations } },
    });
    assert.deepEqual(
      found.filter((finding) => !/required property/.test(finding)),
      [],
    );
  }
});
