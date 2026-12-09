import type { Meta, StoryObj } from '@storybook/react-vite';
import { Playground } from './Playground';

/**
 * The walkerOS playground: a tagged component, the event it sends, the mapping
 * and the gtag call it becomes, live.
 */
const meta: Meta<typeof Playground> = {
  component: Playground,
  title: 'Demos/Playground',
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;
type Story = StoryObj<typeof Playground>;

export const Default: Story = {
  args: {
    eyebrow: 'Playground',
    title: 'From markup to vendor, live.',
    lead: 'Change the component, its data or the mapping, and watch every view and click turn into a GA4 event.',
  },
};
