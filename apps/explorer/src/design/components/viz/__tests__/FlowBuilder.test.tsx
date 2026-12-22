import React from 'react';
import { fireEvent, render, within } from '@testing-library/react';
import { FlowBuilder } from '../FlowBuilder';
import { FLOW_START, buildFlow } from '../data/flow-builder';

function code(container: HTMLElement): unknown {
  return JSON.parse(
    Array.from(
      container.querySelectorAll('.elb-viz-flow__line'),
      (line) => line.textContent,
    ).join('\n'),
  );
}

function changed(container: HTMLElement): string {
  return Array.from(
    container.querySelectorAll('.elb-viz-flow__line--changed'),
    (line) => line.textContent,
  ).join('\n');
}

describe('FlowBuilder', () => {
  it('starts with a browser flow and nothing marked', () => {
    const { container, getByRole } = render(<FlowBuilder />);
    expect(code(container)).toEqual(buildFlow(FLOW_START));
    expect(changed(container)).toBe('');
    expect(getByRole('status').textContent).toBe('2 sources · 2 destinations');
  });

  it('adds a picked tool to the file, the count and the prompt, and marks its lines', () => {
    const { container, getByRole } = render(<FlowBuilder />);
    const amplitude = getByRole('button', { name: 'Amplitude' });
    expect(amplitude).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(amplitude);
    expect(amplitude).toHaveAttribute('aria-pressed', 'true');
    expect(changed(container)).toContain('@walkeros/web-destination-amplitude');
    expect(changed(container)).not.toContain('web-destination-gtag');
    expect(getByRole('status').textContent).toBe('2 sources · 3 destinations');
    expect(
      container.querySelector('.elb-viz-flow__ask')?.textContent,
    ).toContain('GA4, Amplitude and Meta Pixel');
  });

  it('switches one consent tool for another', () => {
    const { getByRole } = render(<FlowBuilder />);
    const tools = within(getByRole('group', { name: 'Consent (CMP)' }));
    fireEvent.click(tools.getByRole('button', { name: 'Cookiebot' }));
    expect(
      tools
        .getAllByRole('button')
        .filter((tool) => tool.getAttribute('aria-pressed') === 'true')
        .map((tool) => tool.textContent),
    ).toEqual(['Cookiebot']);
  });

  it('keeps each platform its own picks', () => {
    const { container, getByRole } = render(<FlowBuilder />);
    fireEvent.click(getByRole('button', { name: 'Amplitude' }));
    fireEvent.click(getByRole('tab', { name: 'Server' }));
    expect(code(container)).toEqual(
      buildFlow({ ...FLOW_START, platform: 'server' }),
    );
    expect(changed(container)).toBe('');
    fireEvent.click(getByRole('tab', { name: 'Browser' }));
    expect(getByRole('button', { name: 'Amplitude' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
