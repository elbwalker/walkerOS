import type { AttributeNode } from '../types';
import { skeletonRows } from '../utils/skeletonRows';

const PRICE: AttributeNode = {
  element: 'span',
  path: 'div > span',
  attributes: { entity: 'price', properties: [] },
  children: [],
};

const PRODUCT: AttributeNode = {
  element: 'div',
  path: 'div',
  htmlMarkup: '<div\n  data-elb="product"\n></div>',
  attributes: {
    entity: 'product',
    action: 'load:view;click',
    context: { shopping: 'discover' },
    properties: [
      { key: 'id', value: 42, origin: 'data' },
      { key: 'cta', value: 'Buy', origin: 'scoped' },
      { key: 'empty', value: {}, origin: 'data' },
    ],
  },
  children: [PRICE],
};

test('the globals come first, then each entity with its tags and the entities it holds', () => {
  const rows = skeletonRows(
    [PRODUCT],
    [{ key: 'pagegroup', value: 'shop', origin: 'data' }],
  );
  expect(
    rows.map(({ depth, kind, label, value, note, event }) =>
      [depth, kind, label, value, note, event].filter((v) => v !== undefined),
    ),
  ).toEqual([
    [0, 'globals', 'pagegroup: shop'],
    [1, 'entity', 'product'],
    [2, 'data', 'id', '42'],
    [2, 'data', 'cta', 'Buy', 'scoped'],
    [2, 'action', 'load → view', 'product view'],
    [2, 'action', 'click → click', 'product click'],
    [2, 'context', 'shopping: discover'],
    [2, 'entity', 'price'],
  ]);
  expect(new Set(rows.map(({ id }) => id)).size).toBe(rows.length);
  expect(rows[1].markup).toHaveLength(3);
});
