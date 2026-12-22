import type { Meta, StoryObj } from '@storybook/react-vite';
import { FlowBuilder } from './FlowBuilder';

const meta: Meta<typeof FlowBuilder> = {
  title: 'Design/Viz/FlowBuilder',
  component: FlowBuilder,
  tags: ['autodocs'],
};
export default meta;

export const Default: StoryObj<typeof FlowBuilder> = {};
