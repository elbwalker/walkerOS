import { startFlow } from '@walkeros/collector';
import type { Logger } from '@walkeros/core';
import { clone, getEvent, Level } from '@walkeros/core';
import { destinationPinterest } from '..';
import { examples } from '../dev';
import type { Pintrk } from '../types';

describe('pinterest destination consent', () => {
  it('follows the whole consent state: an unrelated update keeps tracking, a revocation stops it', async () => {
    const tracked: unknown[] = [];
    const env = clone(examples.env.push);
    const pintrk: Pintrk = Object.assign(
      (...args: unknown[]) => {
        if (args[0] === 'track') tracked.push(args[1]);
      },
      { queue: [], version: '3.0' },
    );
    env.window.pintrk = pintrk;
    const { elb } = await startFlow({
      destinations: {
        pinterest: {
          code: { ...destinationPinterest, env },
          config: {
            consent: { marketing: true },
            loadScript: false,
            settings: { apiKey: '2612345678901' },
          },
        },
      },
    });

    await elb('walker consent', { marketing: true });
    await elb('walker consent', { analytics: false });
    await elb(getEvent('product view'));
    await elb('walker consent', { marketing: false });
    await elb('walker consent', { marketing: true });
    await elb(getEvent('product add'));

    expect(tracked).toEqual(['product view', 'product add']);
  });
});

describe('pinterest destination rule data', () => {
  it('reports a rule data that is not an object once and sends the event without it', async () => {
    const run = async (rule: object) => {
      const calls: unknown[][] = [];
      const lines: Array<[Level, string, unknown]> = [];
      const handler: Logger.Handler = (level, message, context) => {
        lines.push([level, message, context]);
      };
      const env = clone(examples.env.push);
      env.window.pintrk = Object.assign(
        (...args: unknown[]) => {
          if (args[0] === 'track') calls.push(args);
        },
        { queue: [], version: '3.0' },
      ) as Pintrk;
      const { elb } = await startFlow({
        logger: { handler },
        destinations: {
          pinterest: {
            code: { ...destinationPinterest, env },
            config: {
              loadScript: false,
              settings: { apiKey: '2612345678901' },
              mapping: { product: { view: rule } },
            },
          },
        },
      });
      await elb(getEvent('product view'));
      return {
        calls,
        errors: lines.filter(([level]) => level === Level.ERROR),
      };
    };

    const plain = await run({});
    const bad = await run({ data: 'data.id' });

    expect(bad.calls).toEqual(plain.calls);
    expect(bad.calls).toHaveLength(1);
    expect(plain.errors).toEqual([]);
    expect(bad.errors).toHaveLength(1);
    expect(bad.errors[0][1]).toBe(
      'Mapped data is not an object and is not sent',
    );
    expect(bad.errors[0][2]).toMatchObject({ code: 'not-sent' });
  });
});
