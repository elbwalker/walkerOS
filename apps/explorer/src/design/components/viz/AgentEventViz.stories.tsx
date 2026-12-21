import type { Meta, StoryObj } from '@storybook/react-vite';
import { AgentEventViz } from './AgentEventViz';

const meta: Meta<typeof AgentEventViz> = {
  title: 'Design/Viz/AgentEventViz',
  component: AgentEventViz,
  tags: ['autodocs'],
};
export default meta;

export const Default: StoryObj<typeof AgentEventViz> = {};
