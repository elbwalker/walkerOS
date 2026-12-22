import { startFlow } from '@walkeros/collector';
import { clone, createLogger } from '@walkeros/core';
import { applyExample } from '@walkeros/core/dev';
import type { Config } from './types';
import { destinationVendor } from '.';
import { examples } from './dev';

/**
 * Test template for the destination's own boundaries. The step examples are
 * the tests: `runExamples` in conformance.test.ts runs every example on a real
 * collector. Keep tests here for what no example states, such as ordering or a
 * boundary. Never hard-code a payload: add it to `examples.step` and read it
 * from there.
 */
describe('vendor destination', () => {
  it('queues its calls until the vendor script loads', async () => {
    const { init } = examples.step;
    const env = clone(examples.env.init);
    // The example's settings are `unknown`: the config is restated with its
    // type, and the assertion pins it to the example
    const config: Config = {
      loadScript: true,
      settings: { apiKey: 'YOUR_API_KEY' },
    };
    const own = applyExample(init);
    expect({ ...own.config, settings: own.settings }).toEqual(config);

    const { collector } = await startFlow();
    await destinationVendor.init?.({
      id: 'vendor',
      config,
      env,
      logger: createLogger(),
      collector,
    });

    expect(
      env.window.vendorSdk?.q?.map((args) => ['window.vendorSdk', ...args]),
    ).toEqual(init.out);
  });
});
