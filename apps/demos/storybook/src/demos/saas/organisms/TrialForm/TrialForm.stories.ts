import type { Meta, StoryObj } from '@storybook/react-vite';
import { TrialForm } from './TrialForm';

const meta: Meta<typeof TrialForm> = {
  title: 'SaaS/Organisms/TrialForm',
  component: TrialForm,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'saas'],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
