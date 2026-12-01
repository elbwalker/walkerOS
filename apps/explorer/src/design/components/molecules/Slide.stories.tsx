import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { postFrame, sceneFrame } from '../__stories__/SceneFrame';
import { CheckList } from './CheckList';
import { Slide } from './Slide';
import { Terminal } from './Terminal';

const meta: Meta<typeof Slide> = {
  title: 'Design/Molecules/Slide',
  component: Slide,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
  args: {
    eyebrow: 'Data contracts',
    headline: 'Check every event before it leaves',
    body: 'A contract names the events you expect and the fields each one carries.',
  },
};
export default meta;

// The video and card parts sit in a scene frame; a post part in a post page.
const inScene = { decorators: [sceneFrame('fill')] };

export const Default: StoryObj<typeof Slide> = { ...inScene };

/** A list for a body, and a part beside it. */
export const WithVisual: StoryObj<typeof Slide> = {
  ...inScene,
  args: {
    body: (
      <CheckList
        items={[
          'Events named as entity and action',
          'Required fields checked',
          'Failures reported, never dropped',
        ]}
      />
    ),
    visual: (
      <Terminal
        title="Terminal"
        lines={[
          { kind: 'command', text: 'walkeros validate flow.json' },
          { kind: 'status', status: 'success', text: 'flow.json is valid' },
        ]}
      />
    ),
  },
};

/** A post page's text block: the stepper on the current step, the headline and the lead. */
export const Post: StoryObj<typeof Slide> = {
  args: {
    variant: 'post',
    eyebrow: undefined,
    headline: 'Shape it',
    body: 'Every step of the pipeline sees the event before the next one does.',
    steps: ['Collect', 'Shape', 'Deliver'],
    current: 1,
  },
  decorators: [postFrame({ left: 72, right: 72, top: 156 })],
};
