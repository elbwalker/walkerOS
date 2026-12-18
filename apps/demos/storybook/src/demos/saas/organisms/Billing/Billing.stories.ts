import type { Meta, StoryObj } from '@storybook/react-vite';
import { Billing } from './Billing';

const meta: Meta<typeof Billing> = {
  title: 'SaaS/Organisms/Billing',
  component: Billing,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'saas'],
};

export default meta;
type Story = StoryObj<typeof meta>;

// Muted until "Start subscription", as on every page load.
export const Default: Story = {};
