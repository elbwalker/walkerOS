import type { Meta, StoryObj } from '@storybook/react-vite';
import { JobAd } from './JobAd';

const meta: Meta<typeof JobAd> = {
  title: 'Careers/Organisms/JobAd',
  component: JobAd,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'careers'],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
