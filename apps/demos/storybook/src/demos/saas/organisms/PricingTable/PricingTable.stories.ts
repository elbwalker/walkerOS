import type { Meta, StoryObj } from '@storybook/react-vite';
import { PricingTable } from './PricingTable';

const meta: Meta<typeof PricingTable> = {
  title: 'SaaS/Organisms/PricingTable',
  component: PricingTable,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'saas'],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
