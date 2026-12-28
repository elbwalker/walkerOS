import type { Flow } from '@walkeros/core';
import { Level, isObject } from '@walkeros/core';
import { examples } from '../dev';
import type { Settings } from '../types';
import { startShop } from './flow';
import type { Delivery } from './flow';

function isDelivery(input: unknown): input is Delivery {
  return (
    isObject(input) &&
    isObject(input.headers) &&
    typeof input.rawBody === 'string'
  );
}

/** Sends the example's delivery through a real flow. */
async function run(example: Flow.StepExample<Settings>) {
  const shop = await startShop({
    settings: example.settings,
  });
  const result = await shop.send(isDelivery(example.in) ? example.in : {});
  return { ...shop, result };
}

const all = Object.entries<Flow.StepExample<Settings>>(examples.step);
const decoding = all.filter(([, example]) => !example.outcome);
const failing = all.filter(([, example]) => example.outcome);

describe('step examples', () => {
  it.each(decoding)('%s', async (_name, example) => {
    const { decoded, answers, logs, result } = await run(example);

    expect(
      decoded.length
        ? decoded.map((event) => ['return', event])
        : [['return', false]],
    ).toEqual(example.out);
    expect(result.ok).toBe(true);
    expect(answers).toEqual([]);
    expect(logs.filter(({ level }) => level === Level.ERROR)).toEqual([]);
  });

  it.each(failing)('%s', async (_name, example) => {
    const { delivered, logs, result } = await run(example);

    expect(delivered).toEqual([]);
    expect(result).toMatchObject({
      ok: false,
      reason: {
        code: example.outcome?.code,
        retryable: example.outcome?.retryable,
      },
    });
    expect(logs.filter(({ level }) => level === Level.ERROR)).toHaveLength(1);
  });

  it.each([
    ['badSignature', examples.step.badSignature, 401],
    ['notWired', examples.step.notWired, 500],
  ])('%s is answered with its status', async (_name, example, status) => {
    const { answers } = await run(example);
    expect(answers).toEqual([
      { status, body: { success: false, error: expect.any(String) } },
    ]);
  });

  it.each([
    ['notJson', examples.step.notJson, 'JSON'],
    [
      'orderWithoutMoney',
      examples.step.orderWithoutMoney,
      'subtotal_price_set',
    ],
  ])('%s names the topic and what is missing', async (_name, example, key) => {
    const { answers, logs } = await run(example);
    const [error] = logs.filter(({ level }) => level === Level.ERROR);
    expect(error.text).toContain('orders/create');
    expect(error.text).toContain(key);
    // The source answers: 200, since a resend cannot help.
    expect(answers).toEqual([]);
  });

  it.each([
    ['refundWithoutMoney', examples.step.refundWithoutMoney, 'refunds/create'],
    ['ignoredTopic', examples.step.ignoredTopic, 'carts/update'],
  ])('%s leaves one debug line', async (_name, example, topic) => {
    const { logs } = await run(example);
    expect(
      logs.filter(
        ({ level, message }) =>
          level === Level.DEBUG && message.includes(topic),
      ),
    ).toHaveLength(1);
  });
});
