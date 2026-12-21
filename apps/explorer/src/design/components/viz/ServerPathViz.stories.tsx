import type { Meta, StoryObj } from '@storybook/react-vite';
import { ServerPathViz } from './ServerPathViz';

const meta: Meta<typeof ServerPathViz> = {
  title: 'Design/Viz/ServerPathViz',
  component: ServerPathViz,
  tags: ['autodocs'],
};
export default meta;

export const Default: StoryObj<typeof ServerPathViz> = {};
