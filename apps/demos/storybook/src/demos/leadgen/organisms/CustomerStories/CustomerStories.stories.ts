import type { Meta, StoryObj } from '@storybook/react-vite';
import { CustomerStories } from './CustomerStories';

const meta: Meta<typeof CustomerStories> = {
  title: 'Leadgen/Organisms/CustomerStories',
  component: CustomerStories,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'leadgen'],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
