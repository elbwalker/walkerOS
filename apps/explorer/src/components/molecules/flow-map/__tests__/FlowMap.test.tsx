import React from 'react';
import { render } from '@testing-library/react';
import { FlowMap } from '../FlowMap';

describe('FlowMap collector chain', () => {
  it('draws collector.next inside the collector group, before the fan-out', () => {
    const { container, getByText } = render(
      <FlowMap
        collectorTransformers={{
          validate: { label: 'Validate', next: 'dedupe' },
          dedupe: { label: 'Dedupe' },
        }}
        postTransformers={{ redactor: { label: 'Redactor' } }}
        destinations={{
          ga4: { label: 'GA4', before: 'redactor' },
          bigquery: { label: 'BigQuery' },
        }}
      />,
    );

    const group = container.querySelector('.elb-flow-map__collector-chain');
    expect(group).not.toBeNull();
    expect(getByText('Validate')).toBeTruthy();
    expect(getByText('Dedupe')).toBeTruthy();

    // Collector, the two chain boxes and the redactor all sit left of the
    // destinations column: the chain is drawn before the fan-out.
    const width = Number(group?.getAttribute('width'));
    const x = Number(group?.getAttribute('x'));
    expect(width).toBeGreaterThan(3 * 120);
    expect(x).toBeGreaterThan(0);
  });

  it('reserves no column for an empty sources or destinations record', () => {
    const { container, queryByText } = render(
      <FlowMap
        sources={{}}
        collectorTransformers={{ validate: { label: 'Validate' } }}
        destinations={{}}
      />,
    );

    expect(queryByText('Source')).toBeNull();
    expect(queryByText('Destination')).toBeNull();
    // Edge arrow, collector, gap, validate, edge arrow: 25 + 120 + 50 + 120 + 25
    expect(container.querySelector('svg')?.getAttribute('viewBox')).toMatch(
      /^0 0 340 /,
    );
  });

  it('names a stage link by its linkLabel', () => {
    const { container } = render(
      <FlowMap
        destinations={{
          ga4: {
            label: 'ga4',
            text: 'already in your flow',
            link: '/docs/recipes/ga4',
            linkLabel: 'ga4, already in your flow: GA4 purchases',
          },
        }}
      />,
    );
    const link = container.querySelector('a[href="/docs/recipes/ga4"]');
    expect(link?.getAttribute('aria-label')).toBe(
      'ga4, already in your flow: GA4 purchases',
    );
  });

  it('draws no collector group without collectorTransformers', () => {
    const { container } = render(
      <FlowMap postTransformers={{ redactor: { label: 'Redactor' } }} />,
    );
    expect(
      container.querySelector('.elb-flow-map__collector-chain'),
    ).toBeNull();
  });
});
