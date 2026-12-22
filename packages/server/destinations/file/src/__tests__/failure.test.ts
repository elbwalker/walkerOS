import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import type { Flow, WalkerOS } from '@walkeros/core';
import { getByPath, getEvent, isObject, isString } from '@walkeros/core';
import { destinationFile } from '..';
import { examples } from '../dev';
import type { Env, Settings } from '../types';
import { makeSpyEnv } from './support';

/** A collector with the file destination on `env`, under the key `file`. */
async function fileFlow(settings: Partial<Settings>, env: Env) {
  const { collector } = await startFlow({
    logger: { level: 'ERROR', handler: () => undefined },
    destinations: {
      file: { code: destinationFile, config: { settings }, env },
    },
  });
  return collector;
}

function isEvent(value: unknown): value is WalkerOS.DeepPartialEvent {
  return isObject(value) && typeof value.name === 'string';
}

/** A tenant example's settings: a key filename and its basePath. */
function tenantSettings(example: Flow.StepExample): Partial<Settings> {
  const own = example.settings;
  if (!isObject(own) || !isObject(own.filename) || !isString(own.filename.key))
    throw new Error('example without a key filename');
  const basePath = isString(own.basePath) ? own.basePath : undefined;
  return { filename: { key: own.filename.key }, basePath };
}

describe('file destination on a failing disk', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'walkeros-file-fail-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('fails the push when the file cannot be written, without crashing', async () => {
    // A directory as the filename: opening it for append fails (EISDIR).
    const { collector } = await startFlow({
      logger: { level: 'ERROR', handler: () => undefined },
      destinations: {
        file: {
          code: destinationFile,
          config: { settings: { filename: dir } },
        },
      },
    });

    const result = await collector.push(getEvent('page view'));

    expect(result.ok).toBe(false);
    expect(result.failed?.file?.reason).toMatchObject({
      code: 'transport',
      message: expect.stringContaining('file destination: write failed'),
    });
    expect(collector.status.destinations.file.failed).toBe(1);
    expect(collector.destinations.file.dlq).toHaveLength(1);
    // The stream's error event was heard (a crash otherwise).
    expect(
      collector.status.connectionErrors['destination.file'],
    ).toBeGreaterThanOrEqual(1);

    await collector.command('shutdown');
  });

  it.each([
    ['filenameLeavesBase', examples.step.filenameLeavesBase],
    ['filenameAbsolute', examples.step.filenameAbsolute],
  ])(
    'fails a mapped filename that leaves basePath with missing-input (%s)',
    async (_, example: Flow.StepExample) => {
      const env = makeSpyEnv();
      const collector = await fileFlow(tenantSettings(example), env);

      if (!isEvent(example.in)) throw new Error('example without an event');
      const result = await collector.push(example.in);

      expect(result.failed?.file?.reason).toMatchObject({
        code: 'missing-input',
        retryable: false,
      });
      const tenant = getByPath(example.in, 'data.tenant');
      expect(typeof tenant).toBe('string');
      expect(result.failed?.file?.reason?.message).not.toContain(tenant);
      expect(env._spy.mkdirCalls).toEqual([]);
      expect(env._spy.captured.size).toBe(0);
      await collector.command('shutdown');
    },
  );

  it('writes a mapped filename inside basePath', async () => {
    const example = examples.step.jsonlTenantShardKey;
    const env = makeSpyEnv();
    const collector = await fileFlow(tenantSettings(example), env);
    if (!isEvent(example.in)) throw new Error('example without an event');

    expect((await collector.push(example.in)).ok).toBe(true);
    expect([...env._spy.captured.keys()]).toEqual(['../tenants/acme']);
    await collector.command('shutdown');
  });

  it('opens a new file once for two concurrent first pushes', async () => {
    const env = makeSpyEnv();
    const open = jest.spyOn(env.fs, 'createWriteStream');
    const collector = await fileFlow(
      { filename: { key: 'data.tenant' }, basePath: 'tenants' },
      env,
    );
    const event = getEvent('page view', { data: { tenant: 'acme' } });

    const results = await Promise.all([
      collector.push(event),
      collector.push(event),
    ]);

    expect(results.map(({ ok }) => ok)).toEqual([true, true]);
    expect(open).toHaveBeenCalledTimes(1);
    expect(env._spy.captured.get('tenants/acme')?.lines).toHaveLength(2);
    await collector.command('shutdown');
  });

  it('opens a file again after a failed open two pushes shared', async () => {
    const env = makeSpyEnv();
    const mkdir = jest
      .spyOn(env.fs, 'mkdir')
      .mockRejectedValueOnce(new Error('refused'));
    const collector = await fileFlow(
      { filename: { key: 'data.tenant' }, basePath: 'tenants' },
      env,
    );
    const event = getEvent('page view', { data: { tenant: 'acme' } });

    const failed = await Promise.all([
      collector.push(event),
      collector.push(event),
    ]);
    expect(failed.map(({ ok }) => ok)).toEqual([false, false]);

    expect((await collector.push(event)).ok).toBe(true);
    expect(mkdir).toHaveBeenCalledTimes(2);
    await collector.command('shutdown');
  });

  it('keeps two collectors with the same destination key apart', async () => {
    const settings = { filename: 'events.jsonl' };
    const envB = makeSpyEnv();
    const collectorA = await fileFlow(settings, makeSpyEnv());
    const collectorB = await fileFlow(settings, envB);
    await collectorA.push(getEvent('page view'));
    await collectorB.push(getEvent('page view'));

    await collectorA.command('shutdown');
    const result = await collectorB.push(getEvent('page view'));

    expect(result.ok).toBe(true);
    const file = envB._spy.captured.get('events.jsonl');
    expect(file?.lines).toHaveLength(2);
    expect(file?.ended).toBe(false);
    await collectorB.command('shutdown');
  });

  it.each([
    ['EISDIR', false],
    ['EACCES', false],
    ['EROFS', false],
    ['ENOSPC', true],
    ['EMFILE', true],
  ])(
    'marks an open failure retryable only when a retry can heal it (%s)',
    async (code, retryable) => {
      const failing: Env = {
        fs: {
          mkdir: () =>
            Promise.reject(Object.assign(new Error('refused'), { code })),
          createWriteStream: () => {
            throw new Error('opened after a failed mkdir');
          },
        },
      };
      const collector = await fileFlow(
        { filename: { key: 'data.tenant' }, basePath: 'tenants' },
        failing,
      );

      const result = await collector.push(
        getEvent('page view', { data: { tenant: 'acme' } }),
      );

      expect(result.failed?.file?.reason).toEqual({
        code: 'transport',
        message: `file destination: open failed (${code})`,
        retryable,
      });
      await collector.command('shutdown');
    },
  );
});
