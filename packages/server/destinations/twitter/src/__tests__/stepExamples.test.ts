import type { WalkerOS } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { clone, isObject } from '@walkeros/core';
import { examples } from '../dev';
import { expectSimulationResolves } from '@walkeros/core/dev';

type Captured = [callable: string, ...args: unknown[]];

/**
 * X (Twitter) Conversions API destination invokes
 * `env.sendServer(url, body, options)` once per push. The example env pins
 * the OAuth nonce and time, so the signed header is compared too.
 */
describe('Step Examples', () => {
  const mockSendServer = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockSendServer.mockResolvedValue({
      data: { data: { conversions_processed: 1 } },
    });
  });

  // Non-public examples (silent, failures) run in the conformance test.
  const published = Object.entries(examples.step).filter(
    ([, example]) => example.public !== false,
  );

  it.each(published)('%s', async (_name, example) => {
    const event = example.in as WalkerOS.Event;
    const mapping = example.mapping;

    const testEnv = clone(examples.env.push);
    testEnv.sendServer = mockSendServer;

    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    const mappingConfig = mapping
      ? { [event.entity]: { [event.action]: mapping } }
      : undefined;

    await elb('walker destination', {
      code: { ...dest, env: testEnv },
      config: {
        settings: {
          pixelId: 'o8z6j',
          eventId: 'tw-o8z6j-o8z21',
          consumerKey: 'consumer-key',
          consumerSecret: 'consumer-secret',
          accessToken: 'access-token',
          accessTokenSecret: 'access-token-secret',
        },
        mapping: mappingConfig,
      },
    });

    await elb(event);

    const captured: Captured[] = mockSendServer.mock.calls.map((args) => [
      'sendServer',
      ...args,
    ]);

    expect(captured).toEqual(example.out);
  });
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));

// The rule settings push.ts sends; a published example setting any other one
// would teach a setting that has no effect.
const sentRuleSettings = [
  'eventId',
  'value',
  'currency',
  'number_items',
  'description',
];

describe('Step example rule settings', () => {
  const published = Object.entries(examples.step).filter(
    ([, example]) => example.public !== false,
  );

  it.each(published)(
    '%s sets only rule settings the destination sends',
    (_name, example) => {
      const settings =
        isObject(example.mapping) && isObject(example.mapping.settings)
          ? example.mapping.settings
          : {};

      expect(
        Object.keys(settings).filter((key) => !sentRuleSettings.includes(key)),
      ).toEqual([]);
    },
  );
});
