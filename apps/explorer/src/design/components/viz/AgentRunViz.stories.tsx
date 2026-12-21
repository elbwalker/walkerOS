import type { Meta, StoryObj } from '@storybook/react-vite';
import { AgentRunViz } from './AgentRunViz';

const meta: Meta<typeof AgentRunViz> = {
  title: 'Design/Viz/AgentRunViz',
  component: AgentRunViz,
  tags: ['autodocs'],
};
export default meta;

export const Default: StoryObj<typeof AgentRunViz> = {};
