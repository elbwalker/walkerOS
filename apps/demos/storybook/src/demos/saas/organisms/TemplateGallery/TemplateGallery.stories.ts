import type { Meta, StoryObj } from '@storybook/react-vite';
import { TemplateGallery } from './TemplateGallery';

const meta: Meta<typeof TemplateGallery> = {
  title: 'SaaS/Organisms/TemplateGallery',
  component: TemplateGallery,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'saas'],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
