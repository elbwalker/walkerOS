import type { Elb, Flow } from '@walkeros/core';
import { sourceShopify } from '../index';
import { examples } from '../dev';
import type { Settings } from '../types';
import { closeShops } from './flow';

beforeEach(() => {
  jest.useRealTimers();
});
afterEach(closeShops);

describe('step examples', () => {
  it.each(Object.entries<Flow.StepExample<Settings>>(examples.step))(
    '%s',
    async (_name, example) => {
      const elb: jest.MockedFunction<Elb.Fn> = jest
        .fn()
        .mockResolvedValue({ ok: true });
      const { trigger } = await examples.createTrigger({
        sources: {
          shopify: {
            code: (context) =>
              sourceShopify({
                ...context,
                env: { ...context.env, push: elb, elb },
              }),
            config: { settings: example.settings },
          },
        },
      });

      await trigger()(example.in);

      expect(elb.mock.calls.map((args) => ['elb', ...args])).toEqual(
        example.out,
      );
    },
  );
});
