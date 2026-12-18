import type { Meta, StoryObj } from '@storybook/react-vite';
import { StoryPage } from '../../../../shared/stories/StoryPage';
import { TravelPage } from './TravelPage';

// No autodocs: the page is one long story.
const meta: Meta = {
  title: 'Travel/Pages/Travel',
  tags: ['travel'],
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  name: 'Travel',
  render: () => <StoryPage Page={TravelPage} />,
};
