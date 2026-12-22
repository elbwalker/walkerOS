import type { Meta, StoryObj } from '@storybook/react-vite';
import { ArriveFrom } from './ArriveFrom';

const meta: Meta<typeof ArriveFrom> = {
  title: 'Careers/Organisms/ArriveFrom',
  component: ArriveFrom,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'careers'],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
