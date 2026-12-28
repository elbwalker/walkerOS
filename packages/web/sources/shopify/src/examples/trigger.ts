import type { Trigger } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import type { ShopifyPixel } from '../types';
import { installPixel } from './env';

/**
 * `content` is one entry of the queue: a customer event, or a consent change
 * with `customerPrivacy`. It is pushed the way the snippet's subscriptions do.
 */
export const createTrigger: Trigger.CreateFn<unknown, void> = async (
  config,
) => {
  let flow: Trigger.FlowHandle | undefined;
  let pixel: ShopifyPixel | undefined;

  const trigger: Trigger.Fn<unknown, void> = () => async (content) => {
    pixel ??= installPixel();
    if (!flow) {
      const result = await startFlow({ ...config, run: config.run ?? true });
      flow = { collector: result.collector, elb: result.elb };
    }

    pixel.events.push(content);
    // The rules resolve asynchronously, so the event leaves the source later.
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  return {
    get flow() {
      return flow;
    },
    trigger,
  };
};
