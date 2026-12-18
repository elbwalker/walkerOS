import type { Meta, StoryObj } from '@storybook/react-vite';
import { jobs } from '../../data';
import { ApplicationForm } from './ApplicationForm';

const meta: Meta<typeof ApplicationForm> = {
  title: 'Careers/Organisms/ApplicationForm',
  component: ApplicationForm,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'careers'],
};

export default meta;
type Story = StoryObj<typeof meta>;

// Opened, as after "Apply now" on the first job.
export const Default: Story = {
  args: { job: jobs[0] },
};
