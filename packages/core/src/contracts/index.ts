import type { Flow } from '../types';
import base from './base.json';
import ecommerce from './ecommerce.json';
import leadgen from './leadgen.json';
import sales from './sales.json';
import saas from './saas.json';
import publisher from './publisher.json';
import travel from './travel.json';
import app from './app.json';
import recruiting from './recruiting.json';
import hiring from './hiring.json';

type Files = typeof base &
  typeof ecommerce &
  typeof leadgen &
  typeof sales &
  typeof saas &
  typeof publisher &
  typeof travel &
  typeof app &
  typeof recruiting &
  typeof hiring;

// `<entity> <action>` of every event a contract in F defines.
type EventNames<F> = {
  [K in keyof F]: F[K] extends { events: infer E }
    ? {
        [En in keyof E & string]: `${En} ${keyof E[En] & string}`;
      }[keyof E & string]
    : never;
}[keyof F];

/**
 * Names `getEvent` knows: every event of `defaultContracts` plus the generic
 * default `entity action`. Any other name does not compile.
 */
export type StandardEventName = 'entity action' | EventNames<Files>;

/**
 * The default contracts: `default`, the basic contract every site shares, and
 * one contract per site type that extends it, directly or through another.
 * Each event's first example is what `getEvent` returns for its name.
 */
export const defaultContracts: Flow.Contract = {
  ...base,
  ...ecommerce,
  ...leadgen,
  ...sales,
  ...saas,
  ...publisher,
  ...travel,
  ...app,
  ...recruiting,
  ...hiring,
};
