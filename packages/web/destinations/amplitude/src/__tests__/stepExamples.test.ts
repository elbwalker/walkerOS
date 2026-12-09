jest.mock('@amplitude/unified', () => ({
  __esModule: true,
}));

import type {
  Flow,
  WalkerOS,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { clone, isObject } from '@walkeros/core';
import { applyExample } from '@walkeros/core/dev';
import { examples } from '../dev';
import type {
  Env,
  IdentifyInstance,
  RevenueInstance,
  Settings,
} from '../types';

type CallRecord = [string, ...unknown[]];

/**
 * Records a chained Identify instance's operations as a plain-object map
 * that matches the example `out` shape:
 *   { set: { plan: 'premium' }, add: { login_count: 1 } }
 */
class RecordingIdentify implements IdentifyInstance {
  ops: Record<string, Record<string, unknown> | string[] | boolean> = {};
  private ensure<K extends string>(op: K): Record<string, unknown> {
    if (!this.ops[op]) this.ops[op] = {};
    return this.ops[op] as Record<string, unknown>;
  }
  set(p: string, v: unknown) {
    this.ensure('set')[p] = v;
    return this;
  }
  setOnce(p: string, v: unknown) {
    this.ensure('setOnce')[p] = v;
    return this;
  }
  add(p: string, v: number) {
    this.ensure('add')[p] = v;
    return this;
  }
  append(p: string, v: unknown) {
    this.ensure('append')[p] = v;
    return this;
  }
  prepend(p: string, v: unknown) {
    this.ensure('prepend')[p] = v;
    return this;
  }
  preInsert(p: string, v: unknown) {
    this.ensure('preInsert')[p] = v;
    return this;
  }
  postInsert(p: string, v: unknown) {
    this.ensure('postInsert')[p] = v;
    return this;
  }
  remove(p: string, v: unknown) {
    this.ensure('remove')[p] = v;
    return this;
  }
  unset(p: string) {
    if (!this.ops.unset) this.ops.unset = [];
    (this.ops.unset as string[]).push(p);
    return this;
  }
  clearAll() {
    this.ops.clearAll = true;
    return this;
  }
}

/** Same idea for Revenue — records chained setters into a plain object. */
class RecordingRevenue implements RevenueInstance {
  props: Record<string, unknown> = {};
  setProductId(v: string) {
    this.props.productId = v;
    return this;
  }
  setPrice(v: number) {
    this.props.price = v;
    return this;
  }
  setQuantity(v: number) {
    this.props.quantity = v;
    return this;
  }
  setRevenueType(v: string) {
    this.props.revenueType = v;
    return this;
  }
  setCurrency(v: string) {
    this.props.currency = v;
    return this;
  }
  setRevenue(v: number) {
    this.props.revenue = v;
    return this;
  }
  setReceipt(v: string) {
    this.props.receipt = v;
    return this;
  }
  setReceiptSig(v: string) {
    this.props.receiptSig = v;
    return this;
  }
  setEventProperties(v: Record<string, unknown>) {
    this.props.eventProperties = v;
    return this;
  }
}

function spyEnv(env: Env): { env: Env; collected: () => CallRecord[] } {
  const calls: CallRecord[] = [];
  const makeSpy =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([`amplitude.${name}`, ...args]);
    };
  env.amplitude = {
    init: (...args: unknown[]) => {
      calls.push(['amplitude.init', ...args]);
      return { promise: Promise.resolve() };
    },
    add: (...args: unknown[]) => {
      calls.push(['amplitude.add', ...args]);
      return { promise: Promise.resolve() };
    },
    track: ((eventType: string, props?: Record<string, unknown>) => {
      calls.push(['amplitude.track', eventType, props ?? {}]);
    }) as NonNullable<Env['amplitude']>['track'],
    identify: ((id: RecordingIdentify) => {
      calls.push(['amplitude.identify', id.ops]);
    }) as NonNullable<Env['amplitude']>['identify'],
    revenue: ((rev: RecordingRevenue) => {
      calls.push(['amplitude.revenue', rev.props]);
    }) as NonNullable<Env['amplitude']>['revenue'],
    reset: (() => {
      calls.push(['amplitude.reset']);
    }) as NonNullable<Env['amplitude']>['reset'],
    setOptOut: makeSpy('setOptOut') as NonNullable<
      Env['amplitude']
    >['setOptOut'],
    setUserId: makeSpy('setUserId') as NonNullable<
      Env['amplitude']
    >['setUserId'],
    setDeviceId: makeSpy('setDeviceId') as NonNullable<
      Env['amplitude']
    >['setDeviceId'],
    setSessionId: makeSpy('setSessionId') as NonNullable<
      Env['amplitude']
    >['setSessionId'],
    setGroup: makeSpy('setGroup') as NonNullable<Env['amplitude']>['setGroup'],
    groupIdentify: ((type: string, name: string, id: RecordingIdentify) => {
      calls.push(['amplitude.groupIdentify', type, name, id.ops]);
    }) as NonNullable<Env['amplitude']>['groupIdentify'],
    Identify: RecordingIdentify,
    Revenue: RecordingRevenue,
  };
  return { env, collected: () => calls };
}

describe('amplitude destination — step examples', () => {
  // Non-public examples (silent, failures) run in the conformance test.
  const published = Object.entries(examples.step).filter(
    ([, example]) => example.public !== false,
  );

  it.each<[string, Flow.StepExample<Partial<Settings>>]>(published)(
    '%s',
    async (name, example) => {
      const env = clone(examples.env.push) as Env;
      const { env: spiedEnv, collected } = spyEnv(env);

      const dest = jest.requireActual('../').default;
      const { elb } = await startFlow();

      // Effects before this index belong to a revoke's prior grant.
      let before = 0;
      const baseSettings: Partial<Settings> = { apiKey: 'test-project' };

      if (example.command === 'consent') {
        const { settings, config } = applyExample(example, baseSettings);
        await elb('walker destination', {
          code: { ...dest, env: spiedEnv },
          config: { ...config, settings },
        });
        // A revoke acts on a granted destination: its revoked keys are
        // granted first, and only the revoke's own calls are asserted.
        const input = isObject(example.in) ? example.in : {};
        const grant = Object.fromEntries(
          Object.entries(input)
            .filter(([, value]) => value === false)
            .map(([key]) => [key, true]),
        );
        if (Object.keys(grant).length) await elb('walker consent', grant);
        before = collected().length;
        await elb('walker consent', example.in as WalkerOS.Consent);
      } else {
        const event = example.in as WalkerOS.Event;
        const mapping = example.mapping as WalkerOSMapping.Rule | undefined;
        const mappingConfig = mapping
          ? { [event.entity]: { [event.action]: mapping } }
          : undefined;

        const { settings, config } = applyExample(example, baseSettings, {
          mapping: mappingConfig,
        });
        await elb('walker destination', {
          code: { ...dest, env: spiedEnv },
          config: { ...config, settings },
        });
        await elb(event);
      }

      // Drop init — every example triggers init once; it's not part of `out`.
      const expected = (example.out ?? []) as ReadonlyArray<CallRecord>;
      const actual = collected()
        .slice(before)
        .filter(([path]) => path !== 'amplitude.init');

      expect(actual).toEqual(expected);
    },
  );
});
