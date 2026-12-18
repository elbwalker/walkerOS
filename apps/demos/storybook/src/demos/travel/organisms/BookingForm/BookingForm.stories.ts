import type { Meta, StoryObj } from '@storybook/react-vite';
import { offers } from '../../data';
import { BookingForm } from './BookingForm';

const meta: Meta<typeof BookingForm> = {
  title: 'Travel/Organisms/BookingForm',
  component: BookingForm,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'travel'],
};

export default meta;
type Story = StoryObj<typeof meta>;

// Opened, as after "Book now" on the first offer.
export const Default: Story = {
  args: { offer: offers[0] },
};
