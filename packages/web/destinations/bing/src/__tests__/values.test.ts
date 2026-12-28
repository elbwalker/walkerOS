import type { Tag } from '../types';
import { isObject } from '@walkeros/core';
import { event, microsoft, REVENUE, start } from './tag';

beforeEach(() => {
  jest.useRealTimers();
});

describe('values', () => {
  it.each<[string, string, Record<string, unknown>]>([
    ['revenue_value', 'order complete', { revenue_value: '12,50' }],
    ['event_value', 'order complete', { event_value: '1,5' }],
    ['ecomm_totalvalue', 'order complete', { ecomm_totalvalue: '9,99' }],
    ['value', 'order complete', { value: 5 }],
    ['page_path', 'page view', { page_path: 'done' }],
    ['pid.ph', 'order complete', { pid: { ph: '+4512345678' } }],
    ['ecomm_pagetype', 'page view', { ecomm_pagetype: 'home' }],
  ])(
    'sends a %s Microsoft drops or changes as mapped and names the key',
    async (key, name, data) => {
      const { UET, sent } = microsoft(0);
      const { elb, lines } = await start(UET, { data: { fn: () => data } });

      await elb(event('a', {}, name));

      expect(sent).toEqual([
        ['event', expect.any(String), expect.objectContaining(data)],
      ]);
      expect(lines).toEqual([
        {
          level: 'WARN',
          code: 'mapping',
          message: `Microsoft Ads drops or changes ${key}`,
        },
      ]);
    },
  );

  it('warns about nothing Microsoft takes', async () => {
    const pid = { em: 'john@contoso.com', ph: '+14255551234' };
    const { UET, sent } = microsoft(0);
    const { elb, lines } = await start(UET, {
      data: { map: { pid: { value: pid } } },
      mapping: {
        page: { view: { data: { map: { page_title: { value: 'Home' } } } } },
        order: {
          complete: { data: { map: { revenue_value: { value: '12.50' } } } },
        },
      },
    });

    await elb(event('a'));
    await elb(event('b', {}, 'page view'));

    expect(sent).toHaveLength(2);
    expect(lines).toEqual([]);
  });

  it("sends a fixed value again after Microsoft's script wrote into it", async () => {
    const sent: unknown[] = [];
    class UET implements Tag {
      push(...[, , data]: unknown[]) {
        if (!isObject(data) || !isObject(data.pid)) return;
        sent.push(data.pid.em);
        data.pid.em = 'hashed';
      }
    }
    const { elb } = await start(UET, {
      data: { map: { pid: { value: { em: 'john@contoso.com' } } } },
    });

    await elb(event('a'));
    await elb(event('b'));

    expect(sent).toEqual(['john@contoso.com', 'john@contoso.com']);
  });

  it.each([
    ['only revenue without a mapped event_id', {}, {}],
    ['a mapped event_id', { event_id: 'id' }, { event_id: 'a' }],
  ])('sends an empty name with %s', async (_, map, expected) => {
    const { UET, sent } = microsoft(0);
    const { elb } = await start(UET, {
      mapping: {
        order: {
          complete: {
            name: '',
            data: { map: { revenue_value: 'data.value', ...map } },
          },
        },
      },
    });

    await elb(event('a', { value: 5 }));

    expect(sent).toEqual([['event', '', { revenue_value: 5, ...expected }]]);
  });

  it('fails an empty name with only an empty pid', async () => {
    const { UET, sent } = microsoft(0);
    const { elb } = await start(UET, {
      data: { map: { pid: { map: { em: 'user.email' } } } },
      mapping: { order: { complete: { name: '' } } },
    });

    const { failed } = await elb(event('a'));

    expect(failed?.bing?.reason).toMatchObject({ code: 'missing-input' });
    expect(sent).toEqual([]);
  });

  it('sends any event a rule names page_view as a page view', async () => {
    const { UET, sent } = microsoft(0);
    const { elb } = await start(UET, {
      mapping: { order: { complete: { name: 'page_view' } } },
    });

    await elb(event('a'));

    expect(sent).toEqual([['event', 'page_view', { page_path: '/a' }]]);
  });

  it('sends a rule name with the fields every event carries', async () => {
    const { UET, sent } = microsoft(0);
    const { elb } = await start(UET, {
      data: REVENUE,
      mapping: { order: { complete: { name: 'purchase' } } },
    });

    await elb(event('a', { value: 5, currency: 'EUR' }));

    expect(sent).toEqual([
      [
        'event',
        'purchase',
        { event_id: 'a', revenue_value: 5, currency: 'EUR' },
      ],
    ]);
  });
});
