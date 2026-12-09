import type { Meta, StoryObj } from '@storybook/react-vite';
import { htmlTokens } from '../viz/data/tagging';
import { TagTree } from './TagTree';

const meta: Meta<typeof TagTree> = {
  title: 'Design/Molecules/TagTree',
  component: TagTree,
  tags: ['autodocs'],
  args: {
    rows: [
      {
        id: 'globals',
        kind: 'globals',
        depth: 0,
        label: 'pagegroup: shop',
        detail: 'Added to every event on this page.',
      },
      {
        id: 'product',
        kind: 'entity',
        depth: 1,
        label: 'product',
        markup: [htmlTokens('<div data-elb="product">')],
      },
      { id: 'id', kind: 'data', depth: 2, label: 'id', value: 'sku-42' },
      {
        id: 'badge',
        kind: 'data',
        depth: 2,
        label: 'badge',
        value: 'new',
        note: 'scoped',
      },
      {
        id: 'add',
        kind: 'action',
        depth: 2,
        label: 'click → add',
        event: 'product add',
      },
      {
        id: 'context',
        kind: 'context',
        depth: 2,
        label: 'shopping: discover',
        detail: 'Added to all events triggered within.',
      },
    ],
  },
};

export default meta;
type Story = StoryObj<typeof TagTree>;

export const Default: Story = {};

export const Empty: Story = { args: { rows: [] } };
