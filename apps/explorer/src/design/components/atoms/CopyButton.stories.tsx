import type { Meta, StoryObj } from '@storybook/react-vite';
import { CopyButton } from './CopyButton';

const meta: Meta<typeof CopyButton> = {
  title: 'Design/Atoms/CopyButton',
  component: CopyButton,
  tags: ['autodocs'],
  args: {
    text: 'Set up walkerOS for this project. Ask me which tools I send data to and which consent each one needs.',
    children: 'Copy setup prompt',
    done: 'Copied. Paste it into your agent',
    hint: 'Copies this prompt',
  },
};
export default meta;

export const Default: StoryObj<typeof CopyButton> = {};
