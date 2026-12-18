import type { Meta, StoryObj } from '@storybook/react-vite';
import { LeadForm } from './LeadForm';

const meta: Meta<typeof LeadForm> = {
  title: 'Leadgen/Organisms/LeadForm',
  component: LeadForm,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'leadgen'],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
