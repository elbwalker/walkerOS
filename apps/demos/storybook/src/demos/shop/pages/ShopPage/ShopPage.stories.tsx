import type { Meta, StoryObj } from '@storybook/react-vite';
import { StoryPage } from '../../../../shared/stories/StoryPage';
import { ShopSitePage } from '../../../../site/pages';

// No autodocs: the page is one long story with a sticky consent banner.
const meta: Meta = {
  title: 'Shop/Pages/Shop',
  tags: ['shop'],
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;
type Story = StoryObj;

// The site's Shop: "Add product" appends from the demo catalog.
export const Default: Story = {
  name: 'Shop',
  render: () => <StoryPage Page={ShopSitePage} />,
};
