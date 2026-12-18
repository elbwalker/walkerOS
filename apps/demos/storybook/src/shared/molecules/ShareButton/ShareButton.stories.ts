import type { Meta, StoryObj } from '@storybook/react-vite';
import { ShareButton } from './ShareButton';

const meta: Meta<typeof ShareButton> = {
  title: 'Shared/Molecules/ShareButton',
  component: ShareButton,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs', 'shop', 'media'],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    hash: 'watch',
  },
};
