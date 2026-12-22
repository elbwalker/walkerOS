jest.mock('@google-cloud/pubsub');

import { __getMockCalls, __resetMockCalls } from '@google-cloud/pubsub';
import type { Mapping } from '@walkeros/core';
import { getEvent } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { destinationPubSub } from '..';
import * as examples from '../examples';
import type { Mapping as PubSubMapping } from '../types';
import { expectSimulationResolves } from '@walkeros/core/dev';

const event = getEvent('product view', {
  user: { email: 'person@example.com' },
});

/** Pushes the event under one rule: the result and the published messages. */
async function publish(rule: Mapping.Rule<PubSubMapping>) {
  const { elb } = await startFlow({
    logger: { handler: () => undefined },
    destinations: {
      pubsub: {
        code: destinationPubSub,
        config: {
          settings: { projectId: 'test-project', topic: 'events' },
          mapping: { product: { view: rule } },
        },
      },
    },
  });
  const result = await elb(event);
  const messages = __getMockCalls()
    .filter((call) => call.method === 'publishMessage')
    .map((call) => call.args[1]);
  return { result, messages };
}

beforeEach(() => {
  __resetMockCalls();
});

it('leaves a removed field out of the event it publishes', async () => {
  const { messages } = await publish({ remove: ['user.email'] });

  expect(messages).toHaveLength(1);
  const [message] = messages;
  const data =
    typeof message === 'object' && message !== null && 'data' in message
      ? String(message.data)
      : '';
  expect(data).toContain('product view');
  expect(data).not.toContain('person@example.com');
});

it('sends a number and a boolean as their text', async () => {
  const { result, messages } = await publish({
    settings: {
      attributes: { version: { fn: () => 4 }, sale: { fn: () => false } },
      orderingKey: { fn: () => 4711 },
    },
  });

  expect(result.ok).toBe(true);
  expect(messages).toEqual([
    {
      data: expect.anything(),
      attributes: { version: '4', sale: 'false' },
      orderingKey: '4711',
    },
  ]);
});

// Pub/Sub attributes and ordering keys are strings: a list or an object has no
// form of its own there, and a subscriber filtering on it would miss it.
describe.each<[string, unknown]>([
  ['list', ['x', 'y']],
  ['object', { k: 1 }],
])('a mapped %s', (type, value) => {
  it.each<[string, PubSubMapping]>([
    ['attribute tenant', { attributes: { tenant: { fn: () => value } } }],
    ['ordering key', { orderingKey: { fn: () => value } }],
  ])('fails an %s that resolves to no string', async (key, settings) => {
    const { result, messages } = await publish({ settings });

    expect(result.failed?.pubsub?.reason).toMatchObject({
      code: 'missing-input',
      retryable: false,
      message: expect.stringContaining(`Pub/Sub ${key} resolved to a ${type}`),
    });
    expect(messages).toEqual([]);
  });
});

it('leaves out an attribute and an ordering key without a value', async () => {
  const { result, messages } = await publish({
    settings: {
      attributes: { tenant: 'data.none', entity: 'entity' },
      orderingKey: 'data.none',
    },
  });

  expect(result.ok).toBe(true);
  expect(messages).toEqual([
    { data: expect.anything(), attributes: { entity: 'product' } },
  ]);
});

// Every example's out runs in the conformance test (the kit's item 1).
it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
