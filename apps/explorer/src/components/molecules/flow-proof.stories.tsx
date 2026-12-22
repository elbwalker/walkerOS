import type { Meta, StoryObj } from '@storybook/react-vite';
import { FlowProof } from './flow-proof';
import { proofRows } from './flow-map/fromFlow';
import { keepBroken } from './__stories__/recipes';

/**
 * FlowProof - a flow's examples as one row per event and one cell per step.
 * Select a cell to see its event and what came out.
 */
const meta: Meta<typeof FlowProof> = {
  title: 'Molecules/FlowProof',
  component: FlowProof,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof FlowProof>;

/**
 * A broken order and a complete one through validate, GA4 and the
 * warehouse, then strict mode as a variation.
 */
export const Recipe: Story = {
  args: { rows: proofRows(keepBroken.flow, 'server') },
};
