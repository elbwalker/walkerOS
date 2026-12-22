import type { Env, SqliteClient, SqliteClientFactory } from '../types';

// Narrow helper type aliases so mock functions are typed without `any`.
type ExecuteFn = (sql: string, args?: ReadonlyArray<unknown>) => Promise<void>;
type PrepareFn = (
  sql: string,
) => (args: ReadonlyArray<unknown>) => Promise<void>;
type QueryFn = (
  sql: string,
  args?: ReadonlyArray<unknown>,
) => Promise<ReadonlyArray<Record<string, unknown>>>;
type CloseFn = () => Promise<void>;

const asyncExecute: ExecuteFn = () => Promise.resolve();
const asyncClose: CloseFn = () => Promise.resolve();
const asyncPrepare: PrepareFn = () => () => Promise.resolve();
// A push asks whether its table exists and whether `event_id` is unique, both
// by table name: one row says yes, as for a table `walkeros setup` creates.
const asyncQuery: QueryFn = (_sql, args) =>
  Promise.resolve(typeof args?.[0] === 'string' ? [{ name: args[0] }] : []);

const mockClient: SqliteClient = {
  execute: asyncExecute,
  prepare: asyncPrepare,
  query: asyncQuery,
  close: asyncClose,
};

const mockFactory: SqliteClientFactory = () => Promise.resolve(mockClient);

export const push: Env = {
  SqliteDriver: mockFactory,
};

/**
 * Simulation tracking paths. Specifies which function calls to record when
 * running step examples through the collector. The client comes from the
 * async `SqliteDriver` factory, so the path continues on its resolved value.
 */
export const simulation = ['call:SqliteDriver.execute'];
