import { createEvent } from '@walkeros/core';
import type { Mapping, Rule } from '../types';
import { flowWith, recording } from './support';

const event = createEvent({
  name: 'order complete',
  user: { email: 'a@x.com' },
});

/** The properties one order was sent with, and the lines it left. */
async function send(rule: Rule, data: object) {
  const { calls, client } = recording();
  const { collector, lines } = await flowWith(
    { mapping: { order: { complete: rule } } },
    client,
  );
  const result = await collector.push({ ...event, data: { ...data } });
  expect(result.ok).toBe(true);
  expect(calls).toHaveLength(1);
  return { request: calls[0][1], lines };
}

describe('hubspot properties', () => {
  it.each([
    ['list', ['a', 'b'], 'a,b', ['properties.v']],
    ['object', { a: 1 }, '[object Object]', ['properties.v']],
    ['number', 99.5, '99.5', []],
  ])('a mapped %s', async (_name, v, sent, warned) => {
    const { request, lines } = await send(
      { settings: { properties: { map: { v: 'data.v' } } } },
      { v },
    );

    expect(request).toMatchObject({ properties: { v: sent } });
    expect(lines).toEqual(
      warned.map((error) => [
        expect.any(String),
        expect.objectContaining({ code: 'mapping', error }),
      ]),
    );
  });

  it('names every list and object of one push in one line', async () => {
    const identify: Mapping['identify'] = {
      map: {
        email: 'user.email',
        properties: { map: { tags: 'data.v' } },
      },
    };
    const { calls, client } = recording();
    const { collector, lines } = await flowWith(
      {
        mapping: {
          order: {
            complete: {
              data: { map: { a: 'data.v' } },
              settings: { identify, properties: { map: { b: 'data.v' } } },
            },
          },
        },
      },
      client,
    );
    await collector.push({ ...event, data: { v: ['a', 'b'] } });

    expect(calls.map(([name]) => name)).toEqual(['update', 'send']);
    expect(lines).toEqual([
      [
        expect.any(String),
        expect.objectContaining({
          code: 'mapping',
          error: 'identify.properties.tags, data.a, properties.b',
        }),
      ],
    ]);
  });

  it.each([
    ['Order ID', 1],
    ['a'.repeat(51), 1],
    ['order_id', 0],
  ])('sends the property name %s as named', async (name, warned) => {
    const { request, lines } = await send(
      { settings: { properties: { map: { [name]: 'data.id' } } } },
      { id: 'ord-123' },
    );

    expect(request).toMatchObject({ properties: { [name]: 'ord-123' } });
    expect(lines).toEqual(
      Array(warned).fill([
        expect.any(String),
        expect.objectContaining({ code: 'property-name', error: name }),
      ]),
    );
  });
});

// HubSpot's record ids are numbers, which a store may hand over as such.
it('sends a numeric objectId as text', async () => {
  const { calls, client } = recording();
  const { collector } = await flowWith(
    { settings: { objectId: 'user.hsObjectId' } },
    client,
  );

  const result = await collector.push(
    createEvent({ name: 'page view', user: { hsObjectId: 608051 } }),
  );

  expect(result.ok).toBe(true);
  expect(calls).toEqual([
    ['send', expect.objectContaining({ objectId: '608051' })],
  ]);
});
