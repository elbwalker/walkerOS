import type { Meta, StoryObj } from '@storybook/react-vite';
import { StoryPage } from '../../../../shared/stories/StoryPage';
import { LeadgenPage } from './LeadgenPage';

// No autodocs: the page is one long story.
const meta: Meta = {
  title: 'Leadgen/Pages/Leadgen',
  tags: ['leadgen'],
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  name: 'Lead gen',
  render: () => <StoryPage Page={LeadgenPage} />,
};
