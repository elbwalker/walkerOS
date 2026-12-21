import type { Meta, StoryObj } from '@storybook/react-vite';
import { FlowView } from './flow-view';
import { contract, keepBroken } from './__stories__/recipes';

/**
 * FlowView - one flow of a flow file as a canvas or as its code. The steps a
 * highlighted pointer sits in stand out; a step the reader's flow already
 * has is drawn plain as "already in your flow", linked to its page.
 */
const meta: Meta<typeof FlowView> = {
  title: 'Molecules/FlowView',
  component: FlowView,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof FlowView>;

/**
 * A validate step on collector.next and a stop in GA4's before, with GA4 and
 * the warehouse already in the reader's flow.
 */
export const Recipe: Story = {
  args: {
    flow: keepBroken.flow,
    flowName: 'server',
    highlight: keepBroken.highlight,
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
  },
};
