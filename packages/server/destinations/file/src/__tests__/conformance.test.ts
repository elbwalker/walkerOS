import { mkdtempSync, readdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { conformance } from '@walkeros/collector/dev';
import { destinationFile } from '..';
import { examples, schemas } from '../dev';

describe('file conformance', () => {
  // The runs without env write to the real disk: keep them in a temp dir,
  // the working directory too, where an example's relative filename lands.
  let dir: string;
  const cwd = process.cwd();

  beforeEach(() => {
    jest.useRealTimers();
    dir = mkdtempSync(path.join(tmpdir(), 'walkeros-file-kit-'));
    process.chdir(dir);
  });

  afterEach(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });

  it('conforms', async () => {
    const root = path.join(__dirname, '..', '..');
    // turbo may build this package (dist, .turbo) while its test runs.
    const listing = () =>
      readdirSync(root).filter((name) => name !== 'dist' && name !== '.turbo');
    const before = listing();
    await conformance('destination', destinationFile, {
      profile: 'socket',
      examples: examples.step,
      schema: schemas.settings,
      settings: { filename: path.join(dir, 'events.jsonl') },
      env: { push: examples.env.push, simulation: examples.env.simulation },
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
      pending: [
        { item: 1, example: 'csvObjectCell' },
        { item: 1, example: 'jsonlDailyRotation' },
        { item: 1, example: 'jsonlDefault' },
        { item: 1, example: 'jsonlTenantShardKey' },
        { item: 1, example: 'tsvLog' },
      ],
    });
    // An example's own relative filename lands in the temp dir, not here.
    expect(listing()).toEqual(before);
  });
});
