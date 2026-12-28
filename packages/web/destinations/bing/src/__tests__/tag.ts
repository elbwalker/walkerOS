import type { Elb, WalkerOS } from '@walkeros/core';
import type { Config, Env, Tag, TagOptions, UET } from '../types';
import { startFlow } from '@walkeros/collector';
import { isObject, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationBing } from '..';
import { examples } from '../dev';

const isBad = ([, , data]: unknown[]) =>
  isObject(data) && data.currency === 'EURO';

/**
 * A tag that behaves like Microsoft's: until it runs it queues every push and
 * answers ok, and one bad value in that queue ends all sending. Once it runs, a
 * bad value throws. Without `startsAfter` it never runs.
 */
export function microsoft(startsAfter?: number): {
  UET: UET;
  sent: unknown[][];
  options: TagOptions[];
} {
  const sent: unknown[][] = [];
  const options: TagOptions[] = [];

  class MicrosoftTag implements Tag {
    uetLoaded = false;
    private waiting: unknown[][] = [];

    constructor(tagOptions: TagOptions) {
      options.push(tagOptions);
      if (startsAfter !== undefined)
        setTimeout(() => this.start(), startsAfter);
    }

    private start() {
      for (const call of this.waiting) {
        if (isBad(call)) return;
        sent.push(call);
      }
      this.uetLoaded = true;
    }

    push(...call: unknown[]): void {
      if (!this.uetLoaded) {
        this.waiting.push(call);
        return;
      }
      if (isBad(call))
        throw 'currency value must be ISO standard currency code';
      sent.push(call);
    }
  }

  return { UET: MicrosoftTag, sent, options };
}

/** The sent events by their id, a page view by its path, a signal by its state. */
export const named = (sent: unknown[][]) =>
  sent.map(([, , data]) =>
    isObject(data)
      ? (data.ad_storage ?? data.event_id ?? data.page_path)
      : undefined,
  );

/** Without a consent of its own: an event that carries one is not held. */
export const event = (
  id: string,
  data: WalkerOS.Properties = {},
  name = 'order complete',
): WalkerOS.DeepPartialEvent => ({
  name,
  id,
  data,
  source: {
    type: 'browser',
    platform: 'web',
    url: `https://www.example.com/${id}`,
  },
});

/** Revenue and currency as `data` of every event. */
export const REVENUE: Config['data'] = {
  map: { revenue_value: 'data.value', currency: 'data.currency' },
};

interface Line {
  level: string;
  message: string;
  code?: unknown;
}

export async function start(
  UET: UET | undefined,
  config: Config = {},
  steps = ['bing'],
): Promise<{ elb: Elb.Fn; lines: Line[]; window: Env['window'] }> {
  const lines: Line[] = [];
  const window: Env['window'] = { UET };
  const env = { window, document: mockScriptDocument() };
  const settings = { ...examples.minimal.settings };

  const { elb } = await startFlow({
    logger: {
      level: Level.WARN,
      handler: (level, message, { code }) => {
        lines.push({ level: Level[level], message, code });
      },
    },
    destinations: Object.fromEntries(
      steps.map((step) => [
        step,
        { code: destinationBing, env, config: { settings, ...config } },
      ]),
    ),
  });

  return { elb, lines, window };
}

export const wait = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));
