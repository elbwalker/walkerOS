import { startFlow } from '@walkeros/collector';
import type { Logger } from '@walkeros/core';
import { clone, getEvent, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationPostHog } from '..';
import { examples } from '../dev';
import type { Config } from '../types';

describe('posthog destination consent', () => {
  it('follows the whole consent state: an unrelated update keeps capturing on', async () => {
    const calls: string[] = [];
    const env = clone(examples.env.push);
    env.document = mockScriptDocument();
    const posthog = env.posthog;
    if (!posthog) throw new Error('env.posthog missing');
    posthog.opt_in_capturing = () => {
      calls.push('opt_in');
    };
    posthog.opt_out_capturing = () => {
      calls.push('opt_out');
    };
    const { elb } = await startFlow({
      destinations: {
        posthog: {
          code: { ...destinationPostHog, env },
          config: { consent: { analytics: true }, settings: { apiKey: 'k' } },
        },
      },
    });

    await elb('walker consent', { analytics: true });
    await elb('walker consent', { marketing: true });
    await elb('walker consent', { analytics: false });

    expect(calls).toEqual(['opt_in', 'opt_out']);
  });

  it.each<[string, Partial<Config>, boolean[], string[]]>([
    [
      'config.consent',
      { consent: { analytics: true }, settings: { apiKey: 'k' } },
      [true, true, false, true],
      ['opt_in', 'opt_out', 'opt_in'],
    ],
    [
      'optIn',
      {
        settings: {
          apiKey: 'k',
          cookieless_mode: 'on_reject',
          optIn: { analytics: true },
        },
      },
      [false, true, true],
      ['opt_out', 'opt_in'],
    ],
  ])('opts in once with %s', async (_, config, analytics, expected) => {
    const calls: string[] = [];
    let optedIn = false;
    const env = clone(examples.env.push);
    env.document = mockScriptDocument();
    const posthog = env.posthog;
    if (!posthog) throw new Error('env.posthog missing');
    posthog.has_opted_in_capturing = () => optedIn;
    posthog.opt_in_capturing = () => {
      optedIn = true;
      calls.push('opt_in');
    };
    posthog.opt_out_capturing = () => {
      optedIn = false;
      calls.push('opt_out');
    };
    const { elb } = await startFlow({
      destinations: {
        posthog: { code: { ...destinationPostHog, env }, config },
      },
    });

    for (const granted of analytics)
      await elb('walker consent', { analytics: granted });

    expect(calls).toEqual(expected);
  });
});

describe('posthog destination rule data', () => {
  it('reports a rule data that is not an object once and sends the event without it', async () => {
    const run = async (rule: object) => {
      const calls: unknown[][] = [];
      const lines: Array<[Level, string, unknown]> = [];
      const handler: Logger.Handler = (level, message, context) => {
        lines.push([level, message, context]);
      };
      const env = clone(examples.env.push);
      env.document = mockScriptDocument();
      if (!env.posthog) throw new Error('env.posthog missing');
      env.posthog.capture = (...args: unknown[]) => {
        calls.push(args);
        return { event: args[0] };
      };
      const { elb } = await startFlow({
        logger: { handler },
        destinations: {
          posthog: {
            code: { ...destinationPostHog, env },
            config: {
              settings: { apiKey: 'k' },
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
