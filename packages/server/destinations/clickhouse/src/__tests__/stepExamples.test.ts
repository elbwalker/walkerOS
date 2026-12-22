import type { Flow } from '@walkeros/core';
import { ClickHouseLogLevel } from '@clickhouse/client';
import { createMockContext } from '@walkeros/core';
import { __getCalls, __reset } from '../__mocks__/@clickhouse/client';
import destination from '../';
import { examples } from '../dev';
import type { Credentials, InitSettings, PartialConfig } from '../types';
import { id, isRecord } from './support';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';

function isInitSettings(value: unknown): value is InitSettings {
  if (!isRecord(value)) return false;
  if (typeof value.url !== 'string') return false;
  if (value.database !== undefined && typeof value.database !== 'string')
    return false;
  if (value.table !== undefined && typeof value.table !== 'string')
    return false;
  if (value.maxRetries !== undefined && typeof value.maxRetries !== 'number')
    return false;

  return true;
}

function isCredentials(value: unknown): value is Credentials {
  if (!isRecord(value)) return false;
  if (typeof value.token === 'string') return true;

  return (
    typeof value.username === 'string' && typeof value.password === 'string'
  );
}

/** The config a user copy-pastes, read back from an init step example. */
function toConfig(example: Flow.StepExample, name: string): PartialConfig {
  const { settings, config } = applyExample(example);
  if (!isInitSettings(settings))
    throw new Error(`The ${name} example settings must carry a url`);
  if (config.credentials === undefined) return { settings };
  if (!isCredentials(config.credentials))
    throw new Error(
      `The ${name} example credentials must carry a token, or a username and a password`,
    );

  return { settings, credentials: config.credentials };
}

/** The url's query values, if it parses. */
function queryValues(url: string | undefined): string[] {
  if (!url || !URL.canParse(url)) return [];
  return [...new URL(url).searchParams.values()];
}

/**
 * The url, its query values and every credential value a config carries,
 * none of them empty.
 */
function secretsOf(config: PartialConfig): string[] {
  const url = config.settings?.url;
  const values = [
    url,
    ...queryValues(url),
    ...Object.values(config.credentials ?? {}),
  ];
  return values.filter(
    (value): value is string => typeof value === 'string' && value !== '',
  );
}

const url = 'https://clickhouse.example.com:8443';
const defaults = {
  request_timeout: 4812,
  compression: { request: true },
  log: { level: ClickHouseLogLevel.OFF },
};
const signIn = {
  username: 'walkeros_writer',
  password: '$secret.CLICKHOUSE_PASSWORD',
};

// Every example's out runs in the conformance test (the kit's item 1). The
// client's options carry the credentials, so no simulation records them: here
// they are read off the factory.
describe('clickhouse destination -- init examples', () => {
  beforeEach(() => {
    __reset();
  });

  // init may answer synchronously; the async wrapper makes it a promise.
  const initialize = async (config: PartialConfig) =>
    destination.init(createMockContext({ config, env: examples.env.push, id }));

  it.each([
    ['init' as const, { url, database: 'analytics', ...signIn, ...defaults }],
    [
      'initPassthrough' as const,
      {
        url,
        database: 'analytics',
        ...signIn,
        ...defaults,
        request_timeout: 60000,
        max_open_connections: 25,
        application: 'walkeros',
      },
    ],
    [
      'initIngest' as const,
      {
        url: 'https://clickhouse-proxy.example.com',
        pathname: '/events',
        database: 'default',
        access_token: '$secret.CLICKHOUSE_TOKEN',
        ...defaults,
      },
    ],
  ])('%s creates one client with its options', async (name, options) => {
    await initialize(toConfig(examples.step[name], name));

    expect(__getCalls()).toEqual([['createClient', options]]);
  });

  // The reason of a refused config names places, never the url or a
  // credential value.
  it.each(
    Object.entries(examples.step).filter(
      ([, example]) => example.in === undefined && example.outcome,
    ),
  )('%s quotes no secret', async (name, example) => {
    const config = toConfig(example, name);
    const refusal: unknown = await initialize(config).then(
      () => undefined,
      (error: unknown) => error,
    );

    const message = refusal instanceof Error ? refusal.message : '';
    expect(message).not.toBe('');
    for (const secret of secretsOf(config))
      expect(message).not.toContain(secret);
    expect(__getCalls()).toEqual([]);
  });
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
