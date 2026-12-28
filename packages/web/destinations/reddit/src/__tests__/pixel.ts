import type { Elb, WalkerOS } from '@walkeros/core';
import type { MockScriptDocument } from '@walkeros/web-core/dev';
import type { Config, Rdt } from '../types';
import { startFlow } from '@walkeros/collector';
import { isObject, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationReddit } from '..';

export const A = 'a2_abcdef123456';
export const B = 'a2_fedcba654321';

interface Page {
  rdt?: Rdt;
}

interface Sent {
  pixel?: string;
  event: unknown;
  data: Record<string, unknown>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  isObject(value);

/**
 * Reddit's script as it behaves, also where it hurts: the last `init` gets
 * every event, a call that throws stops the queue behind it, a null among the
 * products throws, `track` takes the visitor's keys out of the object it gets
 * and keeps them for later events, null becomes text, any name is sent, any
 * other command is ignored, and nothing is answered. As it starts, Reddit has
 * written the account's settings, with everything on, into its first line.
 */
export function reddit() {
  const calls: unknown[][] = [];
  const sent: Sent[] = [];
  const visitor: Record<string, unknown> = {};
  const page = { cookies: true, matching: false, setupTool: false, esc: {} };

  return {
    calls,
    sent,
    page,
    /** Reddit's script runs on the page, by our tag or by anyone's. */
    load(window: Page, account?: string) {
      const { rdt } = window;
      if (!rdt) throw new Error('Pixel was not initialized');
      if (account)
        try {
          Reflect.set(rdt, '_serverConfig', {
            pixelId: account,
            aam: { email: true, phone_number: true },
            esc: { page_metadata: true },
            pixelEventConfigs: [{ trackingType: 'Lead' }],
          });
        } catch {
          // as Reddit's first line does
        }
      rdt.sendEvent = (...call) => {
        calls.push(call);
        const [command, name, data] = call;
        if (command === 'init') {
          rdt.pixelId = String(name);
          const settings: unknown = Reflect.get(rdt, '_serverConfig');
          const known = isRecord(settings) && settings.pixelId === name;
          page.matching = known ? !!settings.aam : true;
          page.setupTool = known ? !!settings.pixelEventConfigs : true;
          if (known && isRecord(settings.esc)) page.esc = settings.esc;
        }
        if (command === 'disableFirstPartyCookies') page.cookies = false;
        if (command === 'enableFirstPartyCookies') page.cookies = true;
        if (command !== 'track' || !isRecord(data)) return;
        for (const key of ['email', 'phoneNumber', 'externalId']) {
          if (data[key]) visitor[key] = data[key];
          delete data[key];
        }
        const { products = [], ...rest } = data;
        if (Array.isArray(products))
          for (const product of products) String(product.id);
        for (const key of Object.keys(rest))
          if (rest[key] === null) rest[key] = 'null';
        sent.push({
          pixel: rdt.pixelId,
          event: name,
          data: {
            ...rest,
            ...('products' in data && { products }),
            ...visitor,
          },
        });
      };
      const queue = rdt.callQueue ?? [];
      while (queue.length) {
        const call = queue.shift();
        if (call) rdt.sendEvent(...Array.from(call));
      }
    },
  };
}

/** Reddit's own snippet with its `init`, on a page or in a tag manager. */
export function snippet(window: Page, pixelId = A) {
  const callQueue: unknown[][] = [];
  const rdt: Rdt = Object.assign(
    (...call: unknown[]) =>
      void (rdt.sendEvent ? rdt.sendEvent(...call) : callQueue.push(call)),
    { callQueue },
  );
  window.rdt = window.rdt ?? rdt;
  window.rdt('init', pixelId);
}

/** Without a consent of its own: an event that carries one is not held. */
export const event = (
  name: string,
  id: string,
  props: WalkerOS.DeepPartialEvent = {},
): WalkerOS.DeepPartialEvent => ({ name, id, ...props });

interface Line {
  level: string;
  message: string;
  code?: unknown;
}

interface Flow {
  elb: Elb.Fn;
  lines: Line[];
  window: Page;
  document: MockScriptDocument;
  pixel: ReturnType<typeof reddit>;
  /** Reddit's script arrives. */
  load(): void;
}

/** A flow on a page where Reddit's script arrives with `load`. */
export async function start(
  config: Config = {},
  {
    steps = [A],
    window = {},
    level = Level.WARN,
  }: { steps?: string[]; window?: Page; level?: Level } = {},
): Promise<Flow> {
  const lines: Line[] = [];
  const document = mockScriptDocument();
  const { elb } = await startFlow({
    logger: {
      level,
      handler: (level, message, { code }) => {
        lines.push({ level: Level[level], message, code });
      },
    },
    destinations: Object.fromEntries(
      steps.map((pixelId, index) => [
        `step${index}`,
        {
          code: destinationReddit,
          env: { window, document },
          config: { loadScript: true, settings: { pixelId }, ...config },
        },
      ]),
    ),
  });
  const pixel = reddit();
  return {
    elb,
    lines,
    window,
    document,
    pixel,
    load: () => pixel.load(window, steps[0]),
  };
}

export const reason = (result: Elb.PushResult, step = 'step0') =>
  result.failed?.[step]?.reason;
