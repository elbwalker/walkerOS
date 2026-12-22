import { createMockLogger, getEvent } from '@walkeros/core';
import { expectSimulationResolves } from '@walkeros/core/dev';
import { startFlow, wrapEnv } from '@walkeros/collector';
import { examples } from '../dev';
import type { Env } from '../types';
import { makeSpyEnv } from './support';

// Every example's out runs in the conformance test (the kit's item 1).
describe('@walkeros/server-destination-file step examples', () => {
  it('rejects missing filename in init', async () => {
    const dest = jest.requireActual('../').default;
    const env = makeSpyEnv();
    const logger = createMockLogger();
    await expect(
      dest.init({
        id: 'test-missing-filename',
        config: { settings: {} },
        env,
        logger,
      }),
    ).rejects.toThrow(/filename/i);
  });

  it('rejects tsv without fields in init', async () => {
    const dest = jest.requireActual('../').default;
    const env = makeSpyEnv();
    const logger = createMockLogger();
    await expect(
      dest.init({
        id: 'test-tsv-no-fields',
        config: { settings: { filename: 'a.tsv', format: 'tsv' } },
        env,
        logger,
      }),
    ).rejects.toThrow(/fields/i);
  });

  it('rejects fields with jsonl in init', async () => {
    const dest = jest.requireActual('../').default;
    await expect(
      dest.init({
        id: 'test-jsonl-fields',
        config: { settings: { filename: 'a.jsonl', fields: ['name'] } },
        env: makeSpyEnv(),
        logger: createMockLogger(),
      }),
    ).rejects.toMatchObject({
      code: 'config',
      message: expect.stringContaining('fields'),
    });
  });

  it.each([
    ['a key', { key: 'data.tenant' }],
    ['a function', { fn: () => 'events.jsonl' }],
  ])(
    'rejects a filename mapped by %s without basePath in init',
    async (_, filename) => {
      const dest = jest.requireActual('../').default;
      const env = makeSpyEnv();
      await expect(
        dest.init({
          id: 'test-no-base-path',
          config: { settings: { filename } },
          env,
          logger: createMockLogger(),
        }),
      ).rejects.toMatchObject({
        name: 'StepError',
        code: 'config',
        message: expect.stringContaining('basePath'),
      });
      expect(env._spy.mkdirCalls).toEqual([]);
    },
  );

  it('ends the least recently used stream past 256 open files', async () => {
    const env = makeSpyEnv();
    const { collector } = await startFlow({
      destinations: {
        file: {
          code: jest.requireActual('../').default,
          config: {
            settings: {
              filename: { key: 'data.tenant' },
              basePath: 'tenants',
            },
          },
          env,
        },
      },
    });
    const pushTenant = (tenant: string) =>
      collector.push(getEvent('page view', { data: { tenant } }));

    for (let index = 0; index <= 256; index++) await pushTenant(`t${index}`);
    const files = env._spy.captured;
    expect(files.get('tenants/t0')?.ended).toBe(true);
    expect(files.get('tenants/t1')?.ended).toBe(false);

    expect((await pushTenant('t0')).ok).toBe(true);
    expect(files.get('tenants/t0')?.lines).toHaveLength(2);
    expect(files.get('tenants/t1')?.ended).toBe(true);
  });

  it.each([
    ['jsonl', {}],
    ['csv', { format: 'csv', fields: ['name', 'user.email'] }],
  ])('leaves a removed field out of the line (%s)', async (_, format) => {
    const env = makeSpyEnv();
    const { elb } = await startFlow();
    elb('walker destination', {
      code: { ...jest.requireActual('../').default, env },
      config: {
        settings: { filename: 'events.out', ...format },
        mapping: { product: { view: { remove: ['user.email'] } } },
      },
    });

    await elb(
      getEvent('product view', { user: { email: 'person@example.com' } }),
    );

    const lines = [...env._spy.captured.values()].flatMap((f) => f.lines);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('product view');
    expect(lines[0]).not.toContain('person@example.com');
  });

  it('declares simulation paths that resolve', () =>
    expectSimulationResolves(examples.env));

  it('records each written line through the simulation paths', async () => {
    const dest = jest.requireActual('../').default;
    const { wrappedEnv, calls } = wrapEnv({
      ...makeSpyEnv(),
      simulation: examples.env.simulation,
    });
    const fs = wrappedEnv.fs;
    if (!isFs(fs)) throw new Error('fs mock missing');
    const env: Env = { fs };

    const { elb } = await startFlow();
    elb('walker destination', {
      code: { ...dest, env },
      config: { settings: { filename: 'events.jsonl' } },
    });
    await elb({ name: 'page view', data: { title: 'Home' } });

    expect(calls.map((c) => c.fn)).toEqual(['fs.createWriteStream.write']);
    const [line] = calls[0].args;
    if (typeof line !== 'string') throw new Error('line not a string');
    expect(JSON.parse(line)).toMatchObject({
      name: 'page view',
      data: { title: 'Home' },
    });
  });
});

function isFs(value: unknown): value is NonNullable<Env['fs']> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'createWriteStream' in value &&
    typeof value.createWriteStream === 'function' &&
    'mkdir' in value &&
    typeof value.mkdir === 'function'
  );
}
