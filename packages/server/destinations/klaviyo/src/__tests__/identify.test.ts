import { createEvent } from '@walkeros/core';
import type { Settings } from '../types';
import { flowWith, recording } from './support';

/** Page views of these users, in order. */
async function run(
  identify: Settings['identify'],
  users: object[],
  level?: 'ERROR',
) {
  const { events, profiles, env } = recording();
  const { collector, lines } = await flowWith(
    { settings: { identify } },
    env,
    level,
  );
  for (const user of users) {
    const result = await collector.push(
      createEvent({ name: 'page view', user: { ...user } }),
    );
    expect(result.ok).toBe(true);
  }
  return { events, profiles, lines };
}

const ann = { email: 'a@x.com', firstName: 'Ann' };
const bo = { email: 'b@x.com', firstName: 'Bo' };

describe('klaviyo identify', () => {
  const identify = { map: { firstName: 'user.firstName' } };

  it('upserts each person once when their events interleave', async () => {
    const { events, profiles } = await run(identify, [ann, bo, ann, bo]);

    expect(profiles).toEqual([ann, bo]);
    expect(events).toHaveLength(4);
  });

  it('upserts a person again when an attribute changed', async () => {
    const anna = { ...ann, firstName: 'Anna' };
    const { profiles } = await run(identify, [ann, bo, anna, anna]);

    expect(profiles).toEqual([ann, bo, anna]);
  });

  it('forgets the oldest of more than 1000 people', async () => {
    const people = Array.from({ length: 1001 }, (_, i) => ({
      email: `${i}@x.com`,
      firstName: 'Ann',
    }));
    const last = people[1000];
    const { profiles } = await run(identify, [...people, last, people[0]]);

    expect(profiles).toEqual([...people, people[0]]);
  });

  it('sends every attribute Klaviyo has and names the others', async () => {
    const { profiles, lines } = await run(
      { map: { locale: { value: 'de-DE' }, first_name: { value: 'Jane' } } },
      [ann],
      'ERROR',
    );

    expect(profiles).toEqual([{ email: 'a@x.com', locale: 'de-DE' }]);
    expect(lines).toEqual([
      [
        expect.any(String),
        expect.objectContaining({
          code: 'not-sent',
          error: 'identify.first_name',
        }),
      ],
    ]);
  });
});

it('sends a numeric identifier as text', async () => {
  const { events, env } = recording();
  const { collector } = await flowWith(
    { settings: { externalId: 'data.customer' } },
    env,
  );

  const result = await collector.push(
    createEvent({ name: 'page view', data: { customer: 42 }, user: {} }),
  );

  expect(result.ok).toBe(true);
  expect(events).toEqual([
    expect.objectContaining({
      profile: { data: { type: 'profile', attributes: { externalId: '42' } } },
    }),
  ]);
});

it('keeps the event id as the dedup id when a mapped uniqueId finds nothing', async () => {
  const { events, env } = recording();
  const { collector } = await flowWith(
    { settings: { uniqueId: 'data.order' } },
    env,
  );

  await collector.push(
    createEvent({ name: 'page view', id: 'ev1', user: ann }),
  );

  expect(events).toEqual([expect.objectContaining({ uniqueId: 'ev1' })]);
});
