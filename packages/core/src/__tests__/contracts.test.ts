import type { WalkerOS } from '..';
import {
  defaultContracts,
  getByPath,
  getEvent,
  isObject,
  resolveContracts,
} from '..';
import type { StandardEventName } from '..';
import { fnv1a64 } from '../deriveSpanId';

const genericData = {
  string: 'foo',
  number: 1,
  boolean: true,
  array: [0, 'text', false],
  not: undefined,
};
const snack = {
  id: 'ers',
  name: 'Everyday Ruck Snack',
  color: 'black',
  size: 'l',
  price: 420,
};
const cap = { id: 'cc', name: 'Cool Cap', size: 'one size', price: 42 };
const nestedIn = (
  stage: string,
  ...entities: [string, WalkerOS.Properties][]
) =>
  entities.map(([entity, data]) => ({
    entity,
    data,
    context: { shopping: [stage, 0] },
    nested: [],
  }));

describe('getEvent keeps its behaviour', () => {
  it('gives the generic event for entity action', () => {
    expect(getEvent('entity action').data).toStrictEqual(genericData);
  });

  it('gives a generic event under a name no contract knows', () => {
    const event = (getEvent as (name: string) => WalkerOS.Event)('foo bar');
    expect(event.name).toBe('foo bar');
    expect(event.data).toStrictEqual(genericData);
  });

  it('replaces the example data with the data of props', () => {
    expect(getEvent('order complete', { data: { id: 'x' } }).data).toEqual({
      id: 'x',
    });
  });

  it('gives product view its product and no nested entity', () => {
    const event = getEvent('product view');
    expect(event.data).toStrictEqual({ ...snack, currency: 'EUR' });
    expect(event.nested).toStrictEqual([]);
  });

  it.each([
    [
      'cart view' as const,
      { currency: 'EUR', value: 840 },
      nestedIn('cart', ['product', { ...snack, quantity: 2 }]),
    ],
    [
      'checkout start' as const,
      { currency: 'EUR', value: 462 },
      nestedIn('checkout', ['product', snack], ['product', cap]),
    ],
    [
      'order complete' as const,
      {
        id: '0rd3r1d',
        currency: 'EUR',
        value: 462,
        tax: 73.76,
        shipping: 5.22,
        total: 467.22,
      },
      nestedIn(
        'complete',
        ['product', snack],
        ['product', cap],
        ['gift', { name: 'Surprise' }],
      ),
    ],
  ])('gives %s its data and nested', (name, data, nested) => {
    const event = getEvent(name);
    expect(event.data).toStrictEqual(data);
    expect(event.nested).toStrictEqual(nested);
  });
});

// Every event the contracts define, with the contract that files it.
function contractEvents() {
  return Object.entries(defaultContracts).flatMap(([contract, rule]) =>
    Object.entries(rule.events ?? {}).flatMap(([entity, actions]) =>
      Object.entries(actions).map(([action, schema]) => ({
        contract,
        name: `${entity} ${action}` as StandardEventName,
        examples: Array.isArray(schema.examples) ? schema.examples : [],
      })),
    ),
  );
}

describe('defaultContracts', () => {
  it('holds the ten contracts', () => {
    expect(Object.keys(defaultContracts)).toEqual([
      'default',
      'ecommerce',
      'leadgen',
      'sales',
      'saas',
      'publisher',
      'travel',
      'app',
      'recruiting',
      'hiring',
    ]);
  });

  // getEvent reads the first contract that files a name, so a second one
  // would never be read.
  it('files every event in exactly one contract', () => {
    const names = contractEvents().map(({ name }) => name);
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });

  it('extends default from every other contract, directly or through another', () => {
    const root = (key: string): string | undefined => {
      const parent = defaultContracts[key]?.extend;
      return parent && parent !== 'default' ? root(parent) : parent;
    };
    for (const key of Object.keys(defaultContracts))
      expect([key, root(key)]).toEqual([
        key,
        key === 'default' ? undefined : 'default',
      ]);
  });

  it.each<[string, number]>([
    ['recruiting', 16],
    ['hiring', 20],
    ['ecommerce', 20],
    ['publisher', 16],
    ['travel', 15],
    ['saas', 12],
    ['leadgen', 11],
    ['sales', 12],
  ])('resolves %s to %i events', (name, count) => {
    const events = resolveContracts(defaultContracts)[name].events ?? {};
    expect(
      Object.values(events).flatMap((actions) => Object.keys(actions)),
    ).toHaveLength(count);
  });

  it('requires the application id as a string on the hiring stages', () => {
    const { recruiting, hiring } = resolveContracts(defaultContracts);
    const idRule = (contract: unknown, action: string) => {
      const path = `events.application.${action}`;
      return {
        required: getByPath(contract, `${path}.required`),
        dataRequired: getByPath(contract, `${path}.properties.data.required`),
        idType: getByPath(
          contract,
          `${path}.properties.data.properties.id.type`,
        ),
      };
    };
    const web = {
      required: undefined,
      dataRequired: undefined,
      idType: 'string',
    };
    const stage = {
      required: ['data'],
      dataRequired: ['id'],
      idType: 'string',
    };
    expect({
      start: idRule(recruiting, 'start'),
      submit: idRule(recruiting, 'submit'),
      receive: idRule(hiring, 'receive'),
      interview: idRule(hiring, 'interview'),
      offer: idRule(hiring, 'offer'),
      hire: idRule(hiring, 'hire'),
    }).toStrictEqual({
      start: web,
      submit: web,
      receive: stage,
      interview: stage,
      offer: stage,
      hire: stage,
    });
  });

  it.each([
    ['travel', 'booking.start'],
    ['travel', 'booking.complete'],
    ['saas', 'subscription.start'],
    ['saas', 'subscription.cancel'],
    ['leadgen', 'lead.submit'],
    ['leadgen', 'account.create'],
    ['sales', 'lead.convert'],
  ])('types the join key of %s %s as a string and says why', (name, event) => {
    const id = getByPath(
      defaultContracts[name],
      `events.${event}.properties.data.properties.id`,
    );
    expect(id).toMatchObject({
      type: 'string',
      description: expect.stringMatching(
        /always a string, so both systems compare the same value\.$/,
      ),
    });
  });

  it('files filter apply in default, so getEvent reads it there', () => {
    expect(defaultContracts.default.events?.filter?.apply).toBeDefined();
    expect(defaultContracts.travel.events?.filter).toBeUndefined();
    expect(getEvent('filter apply').data).toStrictEqual({
      type: 'price',
      option: 'under 100',
    });
  });

  it('files lead convert in sales, so getEvent reads it there', () => {
    expect(defaultContracts.sales.events?.lead?.convert).toBeDefined();
    expect(defaultContracts.leadgen.events?.lead?.convert).toBeUndefined();
    expect(getEvent('lead convert').data).toStrictEqual({
      id: 'lead_4711',
      value: 2500,
      currency: 'EUR',
    });
  });

  it('gives getEvent the first example of every event, missing parts empty', () => {
    const events = contractEvents();
    expect(events.length).toBeGreaterThan(0);
    for (const { name, examples } of events) {
      const example = isObject(examples[0]) ? examples[0] : {};
      expect(example.name).toBe(name);
      const event = getEvent(name);
      expect({
        name: event.name,
        id: event.id,
        timestamp: event.timestamp,
        data: event.data,
        nested: event.nested,
      }).toStrictEqual({
        name,
        id: fnv1a64(name),
        timestamp: 1700000000000,
        data: example.data ?? {},
        nested: example.nested ?? [],
      });
    }
  });

  it('hands out a copy, so a test that changes its event leaves the next one alone', () => {
    getEvent('product view').data.id = 'changed';
    expect(getEvent('product view').data.id).toBe('ers');
  });
});

// Type checks: tsc fails when an expected error is gone.
export function typeChecks() {
  // @ts-expect-error a name no contract defines does not compile
  getEvent('foo bar');
  // @ts-expect-error props never carry a name; getEvent sets it
  getEvent('order complete', { name: 'x' });
}
