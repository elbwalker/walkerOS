import type { Flow } from '@walkeros/core';
import { flowMapProps, proofRows } from '../fromFlow';
import { contract, keepBroken, purchases } from '../../__stories__/recipes';

describe('flowMapProps', () => {
  it('draws keep-broken: no source, validate on collector.next, a stop marker on GA4, needed steps plain and linked to their provider', () => {
    expect(
      flowMapProps(keepBroken.flow, 'server', {
        highlight: keepBroken.highlight,
        from: keepBroken.from,
      }),
    ).toEqual({
      'aria-label':
        'Server flow: collector, then validate, then ga4 and warehouse. Before ga4: stop when event.source.valid is false.',
      sources: {},
      collector: { highlight: false, link: false },
      collectorTransformers: {
        validate: { label: 'validate', highlight: true, link: false },
      },
      postTransformers: {},
      preTransformers: {},
      destinations: {
        ga4: {
          label: 'ga4',
          highlight: false,
          link: '/docs/recipes/send-purchases-with-items-to-ga4',
          text: 'already in your flow',
          linkLabel: 'ga4, already in your flow: GA4 purchases with items',
        },
        warehouse: {
          label: 'warehouse',
          highlight: false,
          link: '/docs/destinations/server/gcp',
          text: 'already in your flow',
          linkLabel: 'warehouse, already in your flow: Google BigQuery',
        },
      },
      markers: [
        {
          position: 'destination-ga4-left',
          text: 'stop when event.source.valid is false',
        },
      ],
    });
  });

  it('highlights a step that holds one of the parts, and draws no stage for a flow without steps', () => {
    const mapping = flowMapProps(purchases.flow, 'server', {
      highlight: [
        '/flows/server/destinations/ga4/config/mapping/order/complete',
      ],
    });
    expect(mapping.destinations).toEqual({
      ga4: { label: 'ga4', highlight: true, link: false },
    });
    expect(flowMapProps(contract.flow, 'default')).toEqual({});
  });

  it('draws a chain list in order, each gate as a marker in words', () => {
    const flow: Flow.Json = {
      version: 4,
      flows: {
        web: {
          config: { platform: 'web' },
          sources: { browser: { package: 'a', next: 'consent' } },
          transformers: {
            consent: { package: 'b' },
            dedupe: { package: 'c', next: 'validate' },
            validate: { package: 'd' },
            redact: { package: 'e' },
          },
          collector: {
            next: [
              'dedupe',
              {
                match: {
                  or: [
                    { key: 'entity', operator: 'prefix', value: 'test' },
                    {
                      key: 'data.id',
                      operator: 'exists',
                      value: '',
                      not: true,
                    },
                  ],
                },
                stop: true,
              },
            ],
          },
          destinations: {
            api: {
              package: 'f',
              before: {
                match: { key: 'name', operator: 'eq', value: 'page view' },
                next: 'redact',
              },
            },
          },
        },
      },
    };
    const props = flowMapProps(flow, 'web');
    expect(props.sources).toEqual({
      browser: {
        label: 'browser',
        highlight: false,
        link: false,
        next: 'consent',
      },
    });
    expect(props.collectorTransformers).toEqual({
      dedupe: {
        label: 'dedupe',
        highlight: false,
        link: false,
        next: 'validate',
      },
      validate: { label: 'validate', highlight: false, link: false },
    });
    expect(props.destinations?.api.before).toBe('redact');
    expect(props.markers).toEqual([
      {
        position: 'collector-right',
        text: 'stop when entity starts with test or data.id does not exist',
      },
      {
        position: 'destination-api-left',
        text: 'run redact when name is page view',
      },
    ]);
  });
});

describe('proofRows', () => {
  it('reads keep-broken as one row per event with its products, the variation last', () => {
    const nested = [
      {
        entity: 'product',
        data: { id: 'SKU-1', name: 'Trail Runner', price: 129.9, quantity: 1 },
      },
      {
        entity: 'product',
        data: { id: 'SKU-2', name: 'Running Socks', price: 9.95, quantity: 2 },
      },
    ];
    const rows = proofRows(keepBroken.flow, 'server');
    expect(
      rows.map(({ cells, ...row }) => ({
        ...row,
        cells: cells.map(({ step, status }) => `${step}: ${status}`),
      })),
    ).toEqual([
      {
        exampleName: 'orderWithoutCurrency',
        title: 'An order without a currency',
        event: {
          name: 'order complete',
          data: { id: 'ORD-100', value: 149.8 },
          nested,
        },
        differsIn: 'data.currency',
        cells: [
          'validate: source.valid: false',
          'ga4: not sent',
          'warehouse: sent',
        ],
      },
      {
        exampleName: 'orderComplete',
        title: 'An order with its currency',
        event: {
          name: 'order complete',
          data: { id: 'ORD-100', value: 149.8, currency: 'EUR' },
          nested,
        },
        cells: ['validate: source.valid: true', 'ga4: sent', 'warehouse: sent'],
      },
      {
        exampleName: 'strictDropsBrokenOrder',
        title: 'Strict mode: a broken order is dropped',
        event: {
          name: 'order complete',
          data: { id: 'ORD-100', value: 149.8 },
          nested,
        },
        settings: { mode: 'strict' },
        cells: ['validate: dropped'],
      },
    ]);
    const ga4 = keepBroken.flow.flows.server.destinations?.ga4;
    expect(rows[0].cells[1]).toEqual({
      step: 'ga4',
      status: 'not sent',
      description: ga4?.examples?.orderWithoutCurrency?.description,
      example: ga4?.examples?.orderWithoutCurrency,
    });
  });
});
