import React, { type ReactElement } from 'react';
import { render } from '@testing-library/react';
import { EndCard } from '../EndCard';
import { Slide } from '../Slide';
import { StepPills } from '../StepPills';
import { TitleCover } from '../TitleCover';

describe('StepPills', () => {
  it('numbers the steps as an overview, with no step current and no arrows', () => {
    const { container, getAllByRole } = render(
      <StepPills steps={['Collect it.', 'Shape it.']} />,
    );
    expect(getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '01Collect it.',
      '02Shape it.',
    ]);
    expect(container.querySelector('[aria-current]')).toBeNull();
    expect(container.querySelector('.elb-step-pills__arrow')).toBeNull();
  });

  it('as a stepper marks the current step and puts an arrow between steps', () => {
    const { container } = render(
      <StepPills steps={['Collect', 'Shape', 'Deliver']} current={1} />,
    );
    expect(container.querySelector('[aria-current="step"]')?.textContent).toBe(
      '02Shape',
    );
    expect(container.querySelectorAll('.elb-step-pills__arrow')).toHaveLength(
      2,
    );
  });
});

// On a post, the page places these parts; they fill no frame of their own.
describe('post variants', () => {
  it.each<[string, ReactElement]>([
    ['TitleCover', <TitleCover key="cover" title="T" variant="post" />],
    ['Slide', <Slide key="slide" headline="H" variant="post" />],
    ['EndCard', <EndCard key="end" title="T" variant="post" />],
  ])('%s is not full-frame', (_name, element) => {
    expect(render(element).container.firstElementChild).not.toHaveClass(
      'elb-full-frame',
    );
  });

  it('the cover and the closing message put the highlight after the title, in one h1', () => {
    const cover = render(
      <TitleCover title="The new" highlight="release" variant="post" />,
    );
    expect(cover.container.querySelector('h1')?.textContent).toBe(
      'The new release',
    );
    const end = render(
      <EndCard
        title="Try it"
        highlight="today"
        lead="Start small."
        variant="post"
      />,
    );
    expect(end.container.querySelector('h1')?.textContent).toBe('Try it today');
    expect(end.getByText('Start small.')).toBeTruthy();
  });

  it('a step slide opens with its stepper and keeps its lead a paragraph', () => {
    const { container, getByText } = render(
      <Slide
        headline="Shape it"
        body="Every step sees the event."
        steps={['Collect', 'Shape']}
        current={1}
        variant="post"
      />,
    );
    expect(
      container.querySelector('.elb-slide__steps [aria-current]'),
    ).not.toBeNull();
    expect(getByText('Every step sees the event.').tagName).toBe('P');
  });
});
