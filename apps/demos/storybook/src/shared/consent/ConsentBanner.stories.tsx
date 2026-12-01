import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyElb } from '../stories/useStoryControls';
import { ConsentBanner } from './ConsentBanner';

// One story: the banner sends to the addon's collector, so Accept, Decline
// and Reset show each state, and "Not sent" shows while the addon is not
// running.
const meta: Meta<typeof ConsentBanner> = {
  title: 'Shared/Consent/ConsentBanner',
  component: ConsentBanner,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['shop', 'media'],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Banner: Story = {
  args: {
    getElb: storyElb,
  },
};
