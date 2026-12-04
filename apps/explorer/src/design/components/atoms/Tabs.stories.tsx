import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Tabs } from './Tabs';

/**
 * Tabs - a row of tabs; the panels are the caller's. Left and Right move
 * between the tabs.
 */
const meta: Meta<typeof Tabs> = {
  title: 'Design/Atoms/Tabs',
  component: Tabs,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
  },
};
export default meta;

const views = [
  { id: 'preview', label: 'Preview' },
  { id: 'html', label: 'HTML' },
  { id: 'js', label: 'JS' },
];

export const Default: StoryObj<typeof Tabs> = {
  render: () => {
    const [view, setView] = useState('preview');

    return <Tabs items={views} value={view} onChange={setView} label="View" />;
  },
};
