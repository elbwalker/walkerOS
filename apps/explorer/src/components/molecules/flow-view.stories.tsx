import type { Meta, StoryObj } from '@storybook/react-vite';
import { FlowView } from './flow-view';
import { contract, keepBroken } from './__stories__/recipes';

/**
 * FlowView - one flow of a flow file as a canvas or as its code, with the
 * parts it adds below. The steps a part sits in are highlighted; a needed
 * step is drawn plain, with the provider it comes from.
 */
const meta: Meta<typeof FlowView> = {
  title: 'Molecules/FlowView',
  component: FlowView,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof FlowView>;

/**
 * A validate step on collector.next, a stop in GA4's before, and GA4 and the
 * warehouse from their providers.
 */
export const Recipe: Story = {
  args: {
    flow: keepBroken.flow,
    flowName: 'server',
    parts: keepBroken.parts,
    from: keepBroken.from,
  },
};

/**
 * A flow file without steps, here a contract: its code only.
 */
export const WithoutSteps: Story = {
  args: {
    flow: contract.flow,
    flowName: 'default',
    parts: contract.parts,
  },
};
