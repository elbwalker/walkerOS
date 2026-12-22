import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { conformance } from '@walkeros/collector/dev';
import { createMockLogger } from '@walkeros/core';
import { destinationSQLite, setup } from '..';
import { examples, schemas } from '../dev';

describe('sqlite conformance', () => {
  // The runs without env write to the real `./events.db` the examples name.
  let dir: string;
  const cwd = process.cwd();

  beforeEach(async () => {
    jest.useRealTimers();
    dir = mkdtempSync(path.join(tmpdir(), 'walkeros-sqlite-kit-'));
    process.chdir(dir);
    for (const table of ['events', 'siteEvents', 'orders'])
      await setup({
        id: 'sqlite',
        config: {
          settings: { sqlite: { url: './events.db', table } },
          setup: true,
        },
        env: {},
        logger: createMockLogger(),
      });
  });

  afterEach(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });

  // An example's out is the same whichever way the run gets its table.
  it.each([
    ['created by setup', { url: './events.db' }],
    ['created at the first push', { url: ':memory:', schema: 'auto' }],
  ])('conforms on a table %s', async (_, sqlite) => {
    await conformance('destination', destinationSQLite, {
      profile: 'socket',
      examples: examples.step,
      schema: schemas.settings,
      settings: { sqlite },
      env: { push: examples.env.push, simulation: examples.env.simulation },
      root: path.join(__dirname, '..', '..'),
      withoutMinimal:
        'the install line cannot express the driver choice (better-sqlite3 or @libsql/client)',
    });
  });
});
