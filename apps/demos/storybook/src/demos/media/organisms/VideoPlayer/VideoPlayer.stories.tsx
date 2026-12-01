import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { video } from '../../data';
import { VideoPlayer } from './VideoPlayer';

// The states a presenter meets: idle, playing, paused, ended and a send that
// fails. Each story drives the real player to its state.
const meta: Meta<typeof VideoPlayer> = {
  title: 'Media/Organisms/VideoPlayer',
  component: VideoPlayer,
  parameters: {
    layout: 'padded',
  },
  tags: ['autodocs', 'media'],
  args: {
    video,
    elb: async () => ({ ok: true }),
  },
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

const press = async (canvasElement: HTMLElement, name: string) =>
  userEvent.click(within(canvasElement).getByRole('button', { name }));

export const Idle: Story = {};

export const Playing: Story = {
  play: async ({ canvasElement }) => {
    await press(canvasElement, 'Play');
  },
};

export const Paused: Story = {
  play: async ({ canvasElement }) => {
    await press(canvasElement, 'Play');
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await press(canvasElement, 'Pause');
  },
};

export const Ended: Story = {
  args: { video: { ...video, duration: 2 } },
  play: async ({ canvasElement }) => {
    await press(canvasElement, 'Play');
    await expect(
      await within(canvasElement).findByRole(
        'button',
        { name: 'Replay' },
        { timeout: 4000 },
      ),
    ).toBeTruthy();
  },
};

export const SendFails: Story = {
  args: {
    elb: async () => ({ ok: false, error: 'walkerOS is not running.' }),
  },
  play: async ({ canvasElement }) => {
    await press(canvasElement, 'Play');
  },
};
