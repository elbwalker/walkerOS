import type { Meta, StoryObj } from '@storybook/react-vite';
import { postFrame } from '../__stories__/SceneFrame';
import { StepPills } from './StepPills';

const meta: Meta<typeof StepPills> = {
  title: 'Design/Molecules/StepPills',
  component: StepPills,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
  decorators: [postFrame({ left: 72, right: 72, top: 156 })],
  args: { steps: ['Collect', 'Shape', 'Deliver'] },
};
export default meta;

/** The steps as an overview, as a cover lists them. */
export const Overview: StoryObj<typeof StepPills> = {
  args: { steps: ['Collect it.', 'Shape it.', 'Deliver it.'] },
};

/** A stepper on the second step, as a step page opens. */
export const Stepper: StoryObj<typeof StepPills> = {
  args: { current: 1 },
};
