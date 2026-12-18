import type { Meta, StoryObj } from '@storybook/react-vite';
import { PromotionBanner } from './PromotionBanner';

const meta: Meta<typeof PromotionBanner> = {
  title: 'Shared/Organisms/PromotionBanner',
  component: PromotionBanner,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'shop', 'media'],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const KidsMode: Story = {
  args: {
    headline: 'Activate Kids Mode',
    subtitle: 'Create a safe space for younger viewers.',
    buttonText: 'Activate Now',
    backgroundGradient: 'from-surface-2 to-surface',
    promotion: {
      id: 'promo_kids_mode',
      name: 'Activate Kids Mode',
      slot: 'banner',
    },
  },
};

export const PremiumUpgrade: Story = {
  args: {
    headline: 'Upgrade to Premium',
    subtitle: 'Unlock exclusive content and ad-free viewing.',
    buttonText: 'Learn More',
    backgroundGradient: 'from-bg-2 to-surface-2',
    promotion: {
      id: 'promo_premium',
      name: 'Upgrade to Premium',
      slot: 'banner',
    },
  },
};
