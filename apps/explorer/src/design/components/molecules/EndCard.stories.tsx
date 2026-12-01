import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../atoms/Button';
import { postFrame, sceneFrame } from '../__stories__/SceneFrame';
import { EndCard } from './EndCard';

const meta: Meta<typeof EndCard> = {
  title: 'Design/Molecules/EndCard',
  component: EndCard,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
  args: {
    title: 'Try it yourself',
    url: 'https://www.walkeros.io/docs/getting-started/quickstart/walkerjs',
    command: 'npm i @walkeros/walker.js',
  },
};
export default meta;

// The video and card parts sit in a scene frame; a post part in a post page.
const inScene = { decorators: [sceneFrame('fill')] };

export const Default: StoryObj<typeof EndCard> = { ...inScene };

export const WithoutCommand: StoryObj<typeof EndCard> = {
  ...inScene,
  args: { command: undefined },
};

/** A post's closing message: the title with its highlight, the lead and two calls to action. */
export const Post: StoryObj<typeof EndCard> = {
  args: {
    variant: 'post',
    title: 'Try it',
    highlight: 'today',
    lead: 'Start with one page and one destination, and grow from there.',
    url: undefined,
    command: undefined,
    actions: (
      <>
        <Button size="lg" arrow>
          Start now
        </Button>
        <Button size="lg" variant="secondary">
          Read the docs
        </Button>
      </>
    ),
  },
  decorators: [
    postFrame(
      {
        left: 72,
        right: 72,
        top: 0,
        bottom: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      },
      { page: 5, glow: 'middle' },
    ),
  ],
};
