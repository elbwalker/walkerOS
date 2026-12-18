import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { FilterChips, toggle } from './FilterChips';

const meta: Meta<typeof FilterChips> = {
  title: 'Shared/Molecules/FilterChips',
  component: FilterChips,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs', 'shop', 'media'],
};

export default meta;
type Story = StoryObj;

const contentTypes = [
  { value: 'series', label: 'Series' },
  { value: 'movie', label: 'Movies' },
  { value: 'documentary', label: 'Documentaries' },
];

export const Default: Story = {
  render: () => {
    const [selected, setSelected] = useState<readonly string[]>(['movie']);
    return (
      <FilterChips
        label="Content type"
        type="content type"
        options={contentTypes}
        selected={selected}
        onToggle={(value) => setSelected((current) => toggle(current, value))}
      />
    );
  },
};
