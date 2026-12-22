import { createEvent } from '@walkeros/core';
import type { Settings } from '../types';
import { flowWith, recording } from './support';

/** Product views of these visitors, in order. */
async function run(
  settings: Partial<Settings>,
  visits: Array<{ user?: object; data?: object }>,
) {
  const { calls, trackClient } = recording();
  const { push, lines } = await flowWith({ settings }, { trackClient });
  for (const visit of visits)
    expect(
      await push(createEvent({ name: 'product view', user: {}, ...visit })),
    ).toBeUndefined();
  const named = (method: string) =>
    calls.filter(([name]) => name === method).map(([, ...args]) => args);
  return { calls, named, lines };
}

describe('customerio identity', () => {
  it('links the anonymous id once per pair', async () => {
    const { named } = await run({}, [
      { user: { id: 'us3r', session: 's1' } },
      { user: { id: 'us3r', session: 's1' } },
      { user: { id: 'us3r', session: 's2' } },
    ]);

    expect(named('identify')).toEqual([
      ['us3r', { anonymous_id: 's1' }],
      ['us3r', { anonymous_id: 's2' }],
    ]);
    expect(named('track')).toHaveLength(3);
  });

  it('repeats no identify when visitors take turns', async () => {
    const ann = { user: { id: 'ann', session: 's1' } };
    const bo = { user: { id: 'bo', session: 's2' } };
    const { named } = await run({}, [ann, bo, ann, bo]);

    expect(named('identify')).toEqual([
      ['ann', { anonymous_id: 's1' }],
      ['bo', { anonymous_id: 's2' }],
    ]);
    expect(named('track')).toHaveLength(4);
  });

  it('repeats no identify for an event without anonymous id or attributes', async () => {
    const { named } = await run(
      {
        identify: { condition: (event) => Boolean(event), key: 'user.traits' },
      },
      [
        { user: { id: 'us3r', session: 's1', traits: { plan: 'free' } } },
        { user: { id: 'us3r', session: 's1' } },
        { user: { id: 'us3r', traits: { plan: 'free' } } },
      ],
    );

    expect(named('identify')).toEqual([
      ['us3r', { anonymous_id: 's1', plan: 'free' }],
    ]);
  });

  it('identifies again after the person was deleted', async () => {
    const { calls, trackClient } = recording();
    const { push } = await flowWith(
      {
        mapping: {
          user: { delete: { silent: true, settings: { destroy: true } } },
        },
      },
      { trackClient },
    );
    const user = { id: 'us3r', session: 's1' };
    for (const name of ['user login', 'user delete', 'user login'])
      await push(createEvent({ name, user }));

    expect(calls.map(([name]) => name)).toEqual([
      'identify',
      'track',
      'destroy',
      'identify',
      'track',
    ]);
  });

  it('keeps a mapped anonymous_id', async () => {
    const { named } = await run(
      { identify: { map: { anonymous_id: { value: 'mapped' } } } },
      [{ user: { id: 'us3r', session: 's1' } }],
    );

    expect(named('identify')).toEqual([['us3r', { anonymous_id: 'mapped' }]]);
  });

  it('sends a numeric id as mapped', async () => {
    const { named } = await run({ customerId: 'data.uid' }, [
      { data: { uid: 42 } },
    ]);

    expect(named('track')).toEqual([
      [42, expect.objectContaining({ name: 'product view' })],
    ]);
  });

  it('names a mapped id it cannot send', async () => {
    const { calls, lines } = await run({ customerId: 'data.uid' }, [
      { user: { session: 's1' }, data: { uid: { id: 42 } } },
    ]);

    expect(calls.map(([name]) => name)).toEqual(['trackAnonymous']);
    expect(lines).toEqual([
      [
        expect.stringMatching(/^Customer\.io cannot take mapped values/),
        expect.objectContaining({ code: 'not-sent', error: 'customerId' }),
      ],
    ]);
  });
});
