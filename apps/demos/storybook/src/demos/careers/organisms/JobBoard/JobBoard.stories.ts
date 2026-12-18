import type { Meta, StoryObj } from '@storybook/react-vite';
import { JobBoard } from './JobBoard';

const meta: Meta<typeof JobBoard> = {
  title: 'Careers/Organisms/JobBoard',
  component: JobBoard,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'careers'],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
