import type { Meta, StoryObj } from '@storybook/react-vite';
import { OfferList } from './OfferList';

const meta: Meta<typeof OfferList> = {
  title: 'Travel/Organisms/OfferList',
  component: OfferList,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'travel'],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
