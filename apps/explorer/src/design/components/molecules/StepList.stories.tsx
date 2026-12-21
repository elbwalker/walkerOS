import type { Meta, StoryObj } from '@storybook/react-vite';
import { StepList } from './StepList';

const meta: Meta<typeof StepList> = {
  title: 'Design/Molecules/StepList',
  component: StepList,
  tags: ['autodocs'],
  args: {
    steps: [
      { title: 'Keep the old setup', content: 'Run the new one beside it.' },
      { title: 'Move one tool at a time', content: 'Compare, then switch.' },
      { title: 'Switch off the rest', content: 'When you are ready.' },
    ],
  },
};
export default meta;

export const Default: StoryObj<typeof StepList> = {};
