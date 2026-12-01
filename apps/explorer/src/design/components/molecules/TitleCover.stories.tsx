import type { Meta, StoryObj } from '@storybook/react-vite';
import { postFrame, sceneFrame } from '../__stories__/SceneFrame';
import { TitleCover } from './TitleCover';

const meta: Meta<typeof TitleCover> = {
  title: 'Design/Molecules/TitleCover',
  component: TitleCover,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
  args: {
    eyebrow: 'Quickstart',
    title: 'Tag a page with walker.js',
    subtitle: 'One script tag and a few attributes turn a click into an event.',
  },
};
export default meta;

// The video and card parts sit in a scene frame; a post part in a post page.
const inScene = { decorators: [sceneFrame('fill')] };

export const Default: StoryObj<typeof TitleCover> = { ...inScene };

/** A post's cover: the title with its highlight and the steps, placed by the page. */
export const Post: StoryObj<typeof TitleCover> = {
  args: {
    variant: 'post',
    eyebrow: undefined,
    subtitle: undefined,
    title: 'The new',
    highlight: 'release',
    steps: ['Collect it.', 'Shape it.', 'Deliver it.'],
  },
  decorators: [
    postFrame({ left: 72, right: 72, top: 230 }, { page: 1, glow: 'high' }),
  ],
};
