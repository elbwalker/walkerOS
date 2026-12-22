import type { Meta, StoryObj } from '@storybook/react-vite';
import { OfferDetail } from './OfferDetail';

const meta: Meta<typeof OfferDetail> = {
  title: 'Travel/Organisms/OfferDetail',
  component: OfferDetail,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'travel'],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
