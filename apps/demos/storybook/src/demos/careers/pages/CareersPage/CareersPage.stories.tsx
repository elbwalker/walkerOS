import type { Meta, StoryObj } from '@storybook/react-vite';
import { StoryPage } from '../../../../shared/stories/StoryPage';
import { CareersPage } from './CareersPage';

// No autodocs: the page is one long story.
const meta: Meta = {
  title: 'Careers/Pages/Careers',
  tags: ['careers'],
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  name: 'Careers',
  render: () => <StoryPage Page={CareersPage} />,
};
