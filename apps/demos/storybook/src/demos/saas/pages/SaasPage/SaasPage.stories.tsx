import type { Meta, StoryObj } from '@storybook/react-vite';
import { StoryPage } from '../../../../shared/stories/StoryPage';
import { SaasPage } from './SaasPage';

// No autodocs: the page is one long story.
const meta: Meta = {
  title: 'SaaS/Pages/SaaS',
  tags: ['saas'],
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  name: 'SaaS',
  render: () => <StoryPage Page={SaasPage} />,
};
