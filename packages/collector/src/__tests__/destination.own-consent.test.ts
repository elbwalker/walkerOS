// One consent rule for a destination's queued and batched events: an event
// that came with its producer's consent is judged by the state it was
// admitted with; an event with only the collector's floor follows the
// collector's current consent. Every case runs a real collector; only the
// destination is a probe.

import type {
  Destination,
  Elb,
  FlowState,
  Transformer,
  WalkerOS,
} from '@walkeros/core';
import { setByPath } from '@walkeros/core';
import { startFlow } from '..';

type Step = ['consent', WalkerOS.Consent] | ['push', WalkerOS.DeepPartialEvent];

const grant: Step = ['consent', { marketing: true }];
const revoke: Step = ['consent', { marketing: false }];
const push = (id: string, consent?: WalkerOS.Consent): Step => [
  'push',
  { name: 'product view', data: { id }, ...(consent ? { consent } : {}) },
];

async function run(elb: Elb.Fn, steps: Step[]) {
  for (const step of steps)
    if (step[0] === 'consent') await elb('walker consent', step[1]);
    else await elb(step[1]);
}

describe('consent of queued and batched events', () => {
  it.each<[string, WalkerOS.Consent | undefined, Step[], string[], number]>([
    [
      "a producer's denial stays denied",
      undefined,
      [push('a', { marketing: false }), grant],
      [],
      1,
    ],
    [
      "a producer's empty consent stays denied",
      undefined,
      [push('b', {}), grant],
      [],
      1,
    ],
    [
      "the visitor's own later grant on the web",
      { marketing: false },
      [push('web'), grant],
      ['web'],
      0,
    ],
    [
      "A's next granted event",
      undefined,
      [push('a1', { marketing: false }), push('a2', { marketing: true })],
      ['a2'],
      1,
    ],
    // Open case: a server event without consent follows the collector's
    // state, so a collector-wide grant releases it.
    [
      'a server event without consent',
      undefined,
      [push('server'), grant],
      ['server'],
      0,
    ],
    // Open case: an empty own consent is merged with the collector's state
    // at its push, so a collector-wide grant before it lets it through.
    [
      "a collector-wide grant, then another person's empty consent",
      undefined,
      [grant, push('b', {})],
      ['b'],
      0,
    ],
  ])('queue: %s', async (_, consent, steps, pushed, waiting) => {
    const ids: Array<WalkerOS.Property | undefined> = [];
    const { collector, elb } = await startFlow({
      ...(consent ? { consent } : {}),
      destinations: {
        x: {
          code: {
            type: 'probe',
            config: { consent: { marketing: true } },
            push: async (event) => {
              ids.push(event.data.id);
            },
          },
        },
      },
    });

    await run(elb, steps);

    expect(ids).toEqual(pushed);
    expect(collector.destinations.x.queuePush ?? []).toHaveLength(waiting);
  });

  it.each<[string, WalkerOS.Consent | undefined, Step[], string[], number]>([
    [
      'floored, revoked before the flush',
      undefined,
      [grant, push('p1'), push('p2'), revoke],
      [],
      2,
    ],
    [
      'floored, revoked and granted again before the flush',
      undefined,
      [grant, push('p1'), revoke, grant],
      ['p1'],
      0,
    ],
    [
      'only the denied floored entries leave',
      undefined,
      [
        ['consent', { marketing: true, analytics: true }],
        ['push', { name: 'page view', data: { id: 'v1' } }],
        push('p1'),
        ['consent', { analytics: false }],
      ],
      ['p1'],
      1,
    ],
    [
      'own grant, collector state { marketing: false } before the push',
      { marketing: false },
      [push('own', { marketing: true })],
      ['own'],
      0,
    ],
    [
      'own grant, then a collector-wide revocation',
      undefined,
      [push('own', { marketing: true }), revoke],
      ['own'],
      0,
    ],
    [
      'own grant, empty collector state',
      undefined,
      [push('own', { marketing: true })],
      ['own'],
      0,
    ],
  ])('batch: %s', async (_, consent, steps, delivered, skipped) => {
    const batches: Array<Array<WalkerOS.Property | undefined>> = [];
    const states: FlowState[] = [];
    const code: Destination.Instance = {
      type: 'probe',
      config: {
        consent: { marketing: true },
        batch: { wait: 60000 },
        mapping: { page: { view: { consent: { analytics: true } } } },
      },
      push: async () => {},
      pushBatch: async (batch) => {
        batches.push(batch.entries.map((entry) => entry.event.data.id));
      },
    };
    const { collector, elb } = await startFlow({
      ...(consent ? { consent } : {}),
      destinations: { x: { code } },
    });
    collector.observers.add((state) => states.push(state));

    await run(elb, steps);
    await collector.destinations.x.batches?.[' batch-all'].flush();

    expect(batches).toEqual(delivered.length ? [delivered] : []);
    const status = collector.status.destinations.x;
    expect(status.skipped ?? 0).toBe(skipped);
    expect(status.inFlightBatch).toBe(0);
    expect(
      states.filter(
        (state) => state.phase === 'skip' && state.skipReason === 'consent',
      ),
    ).toHaveLength(skipped);
  });

  it('batch: a held event released after a revocation keeps the consent it was pushed with', async () => {
    const batches: Array<Array<WalkerOS.Property | undefined>> = [];
    let vendorGone = true;
    const code: Destination.Instance = {
      type: 'probe',
      config: {
        consent: { marketing: true },
        batch: { wait: 60000 },
        timeout: 50,
      },
      on: (type) => {
        if (type === 'consent' && vendorGone) throw new Error('vendor gone');
      },
      push: async () => {},
      pushBatch: async (batch) => {
        batches.push(batch.entries.map((entry) => entry.event.data.id));
      },
    };
    const { collector, elb } = await startFlow({
      destinations: { x: { code } },
    });

    await run(elb, [grant, push('held')]); // the grant's delivery fails: held
    expect(collector.destinations.x.queuePush?.[0].reason).toBe('held');
    vendorGone = false;
    jest.advanceTimersByTime(50);
    await run(elb, [revoke]); // delivered, then the held event is released
    await collector.destinations.x.batches?.[' batch-all'].flush();

    expect(batches).toEqual([['held']]);
    expect(collector.status.destinations.x.skipped).toBeUndefined();
  });
});

// A floored event stays floored when a collector.next step hands on a copy
// of it, or when a `walker consent` replaces the collector state before the
// destination pass.
describe('a floored event through collector.next or a same-tick grant', () => {
  const step = (
    push: Transformer.Instance['push'],
  ): Transformer.InitTransformer => ({
    code: async (context) => ({ type: 'step', config: context.config, push }),
  });
  const transformers = {
    // Copies the event, as transformer-validate and a mapping policy do.
    copy: step((event) => ({ event: setByPath(event, 'source.checked', 1) })),
    spread: step((event) => ({ event: { ...event, globals: { g: 1 } } })),
    slow: step(async (event) => {
      await Promise.resolve();
      await Promise.resolve();
      return { event };
    }),
  };

  it.each<[string, Transformer.Route | undefined, boolean, string[]]>([
    ['a copying step, then a grant', 'copy', false, ['p1', 'p2']],
    [
      'a many fork, then a grant',
      { many: ['copy', 'spread'] },
      false,
      ['p1', 'p1', 'p2', 'p2'],
    ],
    ['a shallow spread step, then a grant', 'spread', false, ['p1', 'p2']],
    ['no step, a grant in the same tick', undefined, true, ['p1', 'p2']],
    ['an awaiting step, a grant while it awaits', 'slow', true, ['p1', 'p2']],
  ])('queue: %s', async (_, next, sameTick, pushed) => {
    const ids: Array<WalkerOS.Property | undefined> = [];
    const { collector, elb } = await startFlow({
      consent: { marketing: false },
      ...(next ? { next } : {}),
      transformers,
      destinations: {
        x: {
          code: {
            type: 'probe',
            config: { consent: { marketing: true } },
            push: async (event) => {
              ids.push(event.data.id);
            },
          },
        },
      },
    });

    const steps = [push('p1'), grant];
    if (sameTick) await Promise.all(steps.map((s) => run(elb, [s])));
    else await run(elb, steps);
    await run(elb, [push('p2')]);

    expect(ids.sort()).toEqual(pushed);
    expect(collector.destinations.x.queuePush ?? []).toHaveLength(0);
  });

  it('batch: a copying step, revoked before the flush', async () => {
    const batches: Array<Array<WalkerOS.Property | undefined>> = [];
    const { collector, elb } = await startFlow({
      next: 'copy',
      transformers,
      destinations: {
        x: {
          code: {
            type: 'probe',
            config: { consent: { marketing: true }, batch: { wait: 60000 } },
            push: async () => {},
            pushBatch: async (batch) => {
              batches.push(batch.entries.map((entry) => entry.event.data.id));
            },
          },
        },
      },
    });

    await run(elb, [grant, push('p1'), revoke]);
    await collector.destinations.x.batches?.[' batch-all'].flush();

    expect(batches).toEqual([]);
    expect(collector.status.destinations.x.skipped).toBe(1);
    expect(collector.status.destinations.x.inFlightBatch).toBe(0);
  });
});
