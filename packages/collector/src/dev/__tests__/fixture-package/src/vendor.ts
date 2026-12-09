import { isObject, StepError } from '@walkeros/core';
import type { Destination } from '@walkeros/core';

export interface Vendor {
  init(site: string): void | Promise<void>;
  track(name: string, site?: string): void | Promise<void>;
  consent(granted: boolean): void;
}

type Types = Destination.Types<
  { site?: string; mirror?: string },
  unknown,
  { vendor?: Vendor }
>;

function isVendor(value: unknown): value is Vendor {
  return (
    isObject(value) &&
    typeof value.track === 'function' &&
    typeof value.consent === 'function'
  );
}

function vendorOf(env: { vendor?: Vendor }): Vendor {
  if (!env.vendor)
    throw new StepError('Vendor not ready', { code: 'vendor-not-ready' });
  return env.vendor;
}

/** Calls a vendor global; passes consent to it and honours `silent`. */
export const vendorGlobal: Destination.Instance<Types> = {
  type: 'vendor',
  config: {},
  push: async (event, { config, env, rule }) => {
    if (rule?.silent) return;
    try {
      await vendorOf(env).track(event.name, config.settings?.site);
    } catch (error) {
      if (error instanceof StepError) throw error;
      throw new StepError('Vendor call failed', {
        code: 'transport',
        cause: error,
      });
    }
  },
  on: (type, { env, data }) => {
    const vendor = env.vendor;
    if (type !== 'consent' || !isVendor(vendor) || !isObject(data)) return;
    vendor.consent(data.marketing === true);
  },
};

/** The page document of `scriptPage`: it records the scripts inserted. */
export interface ScriptDocument {
  insert(marked: boolean): void;
}

function isScriptDocument(value: unknown): value is ScriptDocument {
  return isObject(value) && typeof value.insert === 'function';
}

/**
 * Inserts its vendor script, marked as loadVendor marks it, into the page's
 * document only with `config.loadScript`, as the linkedin destination does.
 */
export const scriptLoading: Destination.Instance<Types> = {
  ...vendorGlobal,
  type: 'script-loading',
  init: ({ config, env }) => {
    const document = 'document' in env ? env.document : undefined;
    if (config.loadScript && isScriptDocument(document)) document.insert(true);
  },
};

/**
 * Starts its vendor SDK in `init` and awaits it, as fullstory's `fs.init`;
 * a failed start throws `vendor-not-ready`. It requires marketing consent,
 * so the collector initializes it inside the first input that grants it.
 */
export const initCalling: Destination.Instance<Types> = {
  ...vendorGlobal,
  type: 'init-calling',
  config: { consent: { marketing: true } },
  init: async ({ config, env }) => {
    if (!env.vendor) return;
    try {
      await env.vendor.init(config.settings?.site ?? '');
      // A second site starts too, as gtag configures each tool it is given.
      if (config.settings?.mirror)
        await env.vendor.init(config.settings.mirror);
    } catch (error) {
      throw new StepError('Vendor did not start', {
        code: 'vendor-not-ready',
        cause: error,
      });
    }
  },
};

/** Swallows a failed start and a failed call: nothing is reported (item 2). */
export const swallowingSdk: Destination.Instance<Types> = {
  ...vendorGlobal,
  type: 'swallowing-sdk',
  config: {},
  init: async ({ config, env }) => {
    await Promise.resolve(env.vendor?.init(config.settings?.site ?? '')).catch(
      () => undefined,
    );
  },
  push: async (event, { config, env, rule }) => {
    if (rule?.silent) return;
    await Promise.resolve(
      env.vendor?.track(event.name, config.settings?.site),
    ).catch(() => undefined);
  },
};

/**
 * Follows its own `config.consent` at the vendor: on a consent change it
 * tells the vendor whether every key it requires is still granted.
 */
export const consentAware: Destination.Instance<Types> = {
  ...vendorGlobal,
  type: 'consent-aware',
  on: (type, { config, env, data }) => {
    const vendor = env.vendor;
    if (type !== 'consent' || !isVendor(vendor) || !isObject(data)) return;
    const required = Object.keys(config.consent ?? {});
    vendor.consent(required.every((key) => data[key] === true));
  },
};

/** Ignores a revocation: the vendor keeps collecting on its own (I1). */
export const consentIgnoring: Destination.Instance<Types> = {
  ...vendorGlobal,
  type: 'consent-ignoring',
  on: undefined,
};

/** Sends "revoked" to its vendor on every consent change, grant included. */
export const alwaysRevoking: Destination.Instance<Types> = {
  ...vendorGlobal,
  type: 'always-revoking',
  on: (type, { env }) => {
    const vendor = env.vendor;
    if (type !== 'consent' || !isVendor(vendor)) return;
    vendor.consent(false);
  },
};
