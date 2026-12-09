import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Playground } from '../Playground';

// The server render is the first frame; the flow starts only in effects.
function render(element: React.ReactElement): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(element);
  return host;
}

it('adds no heading without a title, and keeps Reset', () => {
  const host = render(<Playground />);

  expect(host.querySelector('h1')).toBeNull();
  expect(host.querySelectorAll('h2')).toHaveLength(0);
  expect(host.querySelector('.elb-pg__intro')).toBeNull();
  expect(host.querySelector('.elb-pg__reset')?.textContent).toBe('Reset');
});

it('shows the title as the heading, with the panel names under it', () => {
  const host = render(<Playground title="From markup to vendor, live." />);

  expect(host.querySelector('h1')?.textContent).toBe(
    'From markup to vendor, live.',
  );
  expect(host.querySelectorAll('h2')).toHaveLength(4);
});
