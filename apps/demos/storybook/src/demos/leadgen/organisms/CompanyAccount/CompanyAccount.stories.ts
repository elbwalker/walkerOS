import type { Meta, StoryObj } from '@storybook/react-vite';
import { newAccount } from '../../data';
import { CompanyAccount } from './CompanyAccount';

const meta: Meta<typeof CompanyAccount> = {
  title: 'Leadgen/Organisms/CompanyAccount',
  component: CompanyAccount,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs', 'leadgen'],
};

export default meta;
type Story = StoryObj<typeof meta>;

// As on the load after "Sign up as" Nina New.
export const Default: Story = {
  args: { account: newAccount, opened: true },
};
