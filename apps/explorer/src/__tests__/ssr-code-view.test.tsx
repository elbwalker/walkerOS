import React from 'react';
import { renderToString } from 'react-dom/server';
import { CodeView } from '../components/molecules/code-view';
import { Grid } from '../components/atoms/grid';
import { StepExample } from '../components/molecules/step-example';

const view = (props: { height?: number }) => (
  <CodeView label="/flows/web/collector/globals" code="{}" {...props} />
);

// Static code sizes to its content unless a height is given or a Grid sizes
// the row; a fixed-height box around a few lines is the defect this guards.
it.each<[string, React.ReactElement, boolean]>([
  ['standalone', view({}), true],
  ['explicit height', view({ height: 480 }), false],
  ['inside a Grid', <Grid key="grid">{view({})}</Grid>, false],
])('CodeView fits its code: %s', (_, element, fits) => {
  const html = renderToString(element);

  expect(html.includes('elb-code-view--fit')).toBe(fits);
});

// The website's Markdown export reads these back from the FlowSlice
// (CodeView) and FlowExample (StepExample) figures and throws without them.
it.each<[string, React.ReactElement, string[]]>([
  ['CodeView', view({}), ['/flows/web/collector/globals']],
  [
    'StepExample',
    <StepExample
      key="example"
      example={{ in: { name: 'page view' }, out: [['gtag', 'event']] }}
    />,
    ['Event', 'Out'],
  ],
])(
  '%s keeps the export DOM: span.elb-explorer-label and pre > code with a language',
  (_, element, labels) => {
    const root = document.createElement('div');
    root.innerHTML = renderToString(element);

    expect(
      Array.from(
        root.querySelectorAll('span.elb-explorer-label'),
        (label) => label.textContent,
      ),
    ).toEqual(labels);
    expect(
      root.querySelectorAll('pre > code[class*="language-"]'),
    ).toHaveLength(labels.length);
  },
);
