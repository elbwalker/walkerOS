import { startFlow } from '@walkeros/collector';
import type { Logger } from '@walkeros/core';
import { clone, getEvent, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationMixpanel } from '..';
import { examples } from '../dev';

describe('mixpanel destination consent', () => {
  it('follows the whole consent state: an unrelated update keeps tracking on', async () => {
    const calls: string[] = [];
    const env = clone(examples.env.push);
    env.document = mockScriptDocument();
    const mixpanel = env.mixpanel;
    if (!mixpanel) throw new Error('env.mixpanel missing');
    mixpanel.opt_in_tracking = () => {
      calls.push('opt_in');
    };
    mixpanel.opt_out_tracking = () => {
      calls.push('opt_out');
    };
    const { elb } = await startFlow({
      destinations: {
        mixpanel: {
          code: { ...destinationMixpanel, env },
          config: { consent: { analytics: true }, settings: { apiKey: 'k' } },
        },
      },
    });

    await elb('walker consent', { analytics: true });
    await elb('walker consent', { marketing: true });
    await elb('walker consent', { analytics: false });

    expect(calls).toEqual(['opt_in', 'opt_out']);
  });
});

describe('mixpanel destination rule data', () => {
  it('reports a rule data that is not an object once and sends the event without it', async () => {
    const run = async (rule: object) => {
      const calls: unknown[][] = [];
      const lines: Array<[Level, string, unknown]> = [];
      const handler: Logger.Handler = (level, message, context) => {
        lines.push([level, message, context]);
      };
      const env = clone(examples.env.push);
      env.document = mockScriptDocument();
      if (!env.mixpanel) throw new Error('env.mixpanel missing');
      env.mixpanel.track = (...args: unknown[]) => {
        calls.push(args);
      };
      const { elb } = await startFlow({
        logger: { handler },
        destinations: {
          mixpanel: {
            code: { ...destinationMixpanel, env },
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
