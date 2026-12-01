import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PostPage } from './PostPage';

const meta: Meta<typeof PostPage> = {
  title: 'Design/Layout/PostPage',
  component: PostPage,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
  // A 4:5 page at its own size.
  decorators: [
    (Story) => (
      <div style={{ width: 1080, height: 1350 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    logo: <strong>Brand</strong>,
    page: 2,
    pages: 5,
    glow: 'low',
  },
};
export default meta;

/** A step page's ground: the header with its progress and counter, the glow low. */
export const Default: StoryObj<typeof PostPage> = {};

/** The first page: the glow high and a pill that asks to go on. */
export const Cover: StoryObj<typeof PostPage> = {
  args: { page: 1, glow: 'high', next: 'Swipe' },
};

/** The last page: the glow in the middle and a foot with the address. */
export const Closing: StoryObj<typeof PostPage> = {
  args: {
    page: 5,
    glow: 'middle',
    footer: 'Collect · Shape · Deliver',
    url: 'https://example.com',
  },
};
