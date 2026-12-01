import { act, fireEvent, within } from '@testing-library/react';
import type { ComponentType } from 'react';
import type { Root } from 'react-dom/client';
import {
  isObject,
  isString,
  resolveContracts,
  type Collector,
  type Destination,
  type Flow,
  type WalkerOS,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { validateEventAgainstContract } from '@walkeros/transformer-validate';
import {
  getAllEvents,
  sourceBrowser,
  Triggers,
} from '@walkeros/web-source-browser';
import { sourceSession } from '@walkeros/web-source-session';
import base from '../../../../../packages/cli/examples/contracts/base.json';
import ecommerce from '../../../../../packages/cli/examples/contracts/ecommerce.json';
import publisher from '../../../../../packages/cli/examples/contracts/publisher.json';
import { MediaPage } from '../demos/media';
import { extras as mediaExtras } from '../demos/media/extras';
import { extras as shopExtras } from '../demos/shop/extras';
import type { DemoPageProps } from '../shared/controls';
import { bootDemo } from './boot';
import { ShopSitePage } from './pages';
import { WALKER_JS_URL, currentElb } from './walkerjs';

const written: Flow.Contract = { ...base, ...ecommerce, ...publisher };
const contracts = resolveContracts(written);
const handled: string[] = Object.values(Triggers);

// A contract example is an event as its author wrote it: an object with a
// name. Whether its parts hold is what the verdict decides.
function isWrittenEvent(value: unknown): value is WalkerOS.DeepPartialEvent {
  return isObject(value) && isString(value.name);
}

function examplesOf(
  rule: Record<string, unknown>,
): WalkerOS.DeepPartialEvent[] {
  const examples: unknown[] = Array.isArray(rule.examples) ? rule.examples : [];
  return examples.filter(isWrittenEvent);
}

// Every example a contract file carries, its whole-event schema's included,
// with the entity and action it is filed under.
const examples = Object.entries(written).flatMap(([contract, rule]) => [
  ...examplesOf(rule.schema ?? {}).map((example) => ({
    contract,
    name: 'schema',
    example,
  })),
  ...Object.entries(rule.events ?? {}).flatMap(([entity, actions]) =>
    Object.entries(actions).flatMap(([action, schema]) =>
      examplesOf(schema).map((example) => ({
        contract,
        name: `${entity} ${action}`,
        example: { entity, action, ...example },
      })),
    ),
  ),
]);

it.each(examples)(
  '$contract example $name validates',
  ({ contract, example }) => {
    expect(
      validateEventAgainstContract(example, undefined, {
        contracts: [contracts[contract]],
      }).errors,
    ).toEqual([]);
  },
);

const videoUrl = 'https://www.example.com/videos/life-in-code.mp4';

// A video event names its video by id or url, the crosswalk's rule.
it.each([
  { name: 'video start', data: {}, valid: false },
  { name: 'video progress', data: { percent: 25 }, valid: false },
  { name: 'video pause', data: {}, valid: false },
  { name: 'video complete', data: {}, valid: false },
  { name: 'video start', data: { id: 'C_12345' }, valid: true },
  { name: 'video start', data: { url: videoUrl }, valid: true },
  { name: 'video progress', data: { id: 'C_12345', percent: 25 }, valid: true },
  { name: 'video progress', data: { url: videoUrl, percent: 25 }, valid: true },
  { name: 'video pause', data: { id: 'C_12345' }, valid: true },
  { name: 'video pause', data: { url: videoUrl }, valid: true },
  { name: 'video complete', data: { id: 'C_12345' }, valid: true },
  { name: 'video complete', data: { url: videoUrl }, valid: true },
  { name: 'content click', data: {}, valid: false },
  {
    name: 'content click',
    data: { id: 'C_12345', type: 'video' },
    valid: true,
  },
])('publisher $name with $data is valid: $valid', ({ name, data, valid }) => {
  const [entity, action] = name.split(' ');
  const { errors } = validateEventAgainstContract(
    { name, entity, action, data },
    undefined,
    { contracts: [contracts.publisher] },
  );
  // A missing key is reported at its parent, the key named in the message.
  expect(errors).toEqual(
    valid
      ? []
      : expect.arrayContaining([
          expect.objectContaining({
            path: '#/data',
            message: expect.stringContaining('"id"'),
          }),
        ]),
  );
});

interface Report {
  missing: string[];
  invalid: string[];
  repeating: string[];
  unhandledTriggers: string[];
  undeclaredExtras: string[];
  unsentExtras: string[];
}

function report(
  events: WalkerOS.Event[],
  contract: Flow.ContractRule,
  extras: Record<string, string>,
  unhandled: string[],
): Report {
  const sent = new Set(events.map((event) => event.name));
  const planned = Object.entries(contract.events ?? {}).flatMap(
    ([entity, actions]) =>
      entity === '*'
        ? []
        : Object.keys(actions).map((action) => `${entity} ${action}`),
  );
  const outside = [...sent].filter((name) => !planned.includes(name));
  const unique = (names: string[]) => [...new Set(names)];
  return {
    missing: planned.filter((name) => !sent.has(name)),
    invalid: unique(
      events.flatMap((event) =>
        validateEventAgainstContract(event, undefined, {
          contracts: [contract],
        }).errors.map(
          ({ path, message }) => `${event.name} ${path}: ${message}`,
        ),
      ),
    ),
    // `visible` fires again each time the element comes back into view, so a
    // plan event on it repeats while a presenter scrolls.
    // shortcut: only `visible` tags count as repeating, not pulse, wait,
    // hover or code pushes; widen when a page adds one of those.
    repeating: unique(
      events
        .filter(
          (event) =>
            event.trigger === Triggers.Visible && planned.includes(event.name),
        )
        .map((event) => event.name),
    ),
    unhandledTriggers: unique(unhandled),
    undeclaredExtras: outside.filter((name) => !(name in extras)),
    unsentExtras: Object.keys(extras).filter((name) => !sent.has(name)),
  };
}

// Lets the collector's promise chains settle (it runs no timers for this).
const flush = () =>
  act(async () => {
    for (let tick = 0; tick < 300; tick++) await Promise.resolve();
  });

const advance = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

const click = (element: Element) =>
  act(async () => {
    fireEvent.click(element);
  });

interface PageLife {
  root: HTMLElement;
  reactRoot: Root;
  collector: Collector.Instance;
  /** The search the page navigated to, after a persona switch. */
  navigated: () => string | undefined;
}

interface PageRow {
  page: string;
  Page: ComponentType<DemoPageProps>;
  path: string;
  contract: Flow.ContractRule;
  extras: Record<string, string>;
  reducedMotion: boolean;
  /** Brings up and sends what appears only after an interaction. */
  interact: (root: HTMLElement) => Promise<void>;
}

/**
 * One page load on the twin of the demo's walker.js: the page booted as the
 * site boots it, then a collector with the browser source and the session
 * source of the stage flow "Tagging demo", and a capture destination.
 */
async function startLife(
  row: PageRow,
  search: string,
  events: WalkerOS.Event[],
): Promise<PageLife> {
  window.history.replaceState(null, '', `${row.path}${search}`);
  const root = document.createElement('div');
  document.body.appendChild(root);
  let navigated: string | undefined;
  let reactRoot: Root | undefined;
  await act(async () => {
    reactRoot = bootDemo(row.Page, root, (next) => {
      navigated = next;
    });
  });
  if (!reactRoot) throw new Error('The page did not boot.');

  const capture: Destination.Instance = {
    type: 'capture',
    config: {},
    push: (event) => {
      events.push(event);
    },
  };
  let collector: Collector.Instance | undefined;
  await act(async () => {
    ({ collector } = await startFlow({
      run: true,
      sources: {
        browser: {
          code: sourceBrowser,
          config: { settings: { pageview: true } },
        },
        session: {
          code: sourceSession,
          config: { settings: { storage: true, consent: 'functional' } },
        },
      },
      destinations: { capture: { code: capture } },
    }));
  });
  if (!collector) throw new Error('The twin did not start.');
  await flush();
  return { root, reactRoot, collector, navigated: () => navigated };
}

// The reload: walkerOS and the page go, as when the browser leaves the page.
async function endLife(life: PageLife) {
  await act(async () => {
    await life.collector.command('shutdown');
  });
  act(() => life.reactRoot.unmount());
  document.body.replaceChildren();
  Reflect.deleteProperty(window, 'elb');
  Reflect.deleteProperty(window, 'elbLayer');
}

/**
 * Every tag trigger but `load` (the run fired those), resolved by the
 * browser source's own resolver and pushed through the running source, as a
 * fired trigger is. Triggers the source does not handle are collected.
 */
// shortcut: getAllEvents drops a trigger with a parameter (scroll(90),
// wait(3000)) before it reaches here, so such a tag is neither unhandled nor
// an undeclared extra; upgrade when mesh issue
// getallevents-drops-parameterised-triggers is fixed.
async function resolveTags(root: Element, unhandled: string[]) {
  for (const event of getAllEvents(root)) {
    const trigger = event.trigger ?? '';
    if (!handled.includes(trigger)) unhandled.push(trigger);
    if (trigger === Triggers.Load) continue;
    await act(async () => {
      await currentElb(window)?.({
        name: `${event.entity} ${event.action}`,
        ...event,
      });
    });
  }
  await flush();
}

// The parts below arrive with later parts of the page: a control that is not
// there yet is skipped, and its events show as missing, never as a throw.

async function search(root: HTMLElement) {
  const toggle = within(root).queryByRole('button', {
    name: 'Search',
    expanded: false,
  });
  if (!toggle) return;
  await click(toggle);
  const field = within(root).queryByRole('searchbox');
  if (field) fireEvent.change(field, { target: { value: 'tracking' } });
}

async function order(root: HTMLElement) {
  for (const legend of ['Delivery method', 'Payment']) {
    const group = within(root).queryByRole('group', { name: legend });
    const [first] = group ? within(group).queryAllByRole('radio') : [];
    if (first) await click(first);
  }
  const confirm = within(root).queryByRole('button', {
    name: 'Confirm order',
  });
  if (confirm) await click(confirm);
  await flush();
}

// Plays past 10 and 25 percent, pauses, resumes and plays to the end.
async function watch(root: HTMLElement) {
  const play = within(root).queryByRole('button', { name: 'Play' });
  if (!play) return;
  await click(play);
  await advance(9000);
  const pause = within(root).queryByRole('button', { name: 'Pause' });
  if (pause) await click(pause);
  const resume = within(root).queryByRole('button', { name: 'Play' });
  if (resume) await click(resume);
  await advance(25000);
  await flush();
}

/** Picks a persona from a group of the user menu; the search it navigates to. */
async function choosePersona(
  life: PageLife,
  group: string,
  persona: string,
): Promise<string | undefined> {
  const menuButton = within(life.root).queryByRole('button', {
    name: /^Demo user:/,
  });
  if (!menuButton) return undefined;
  await click(menuButton);
  const options = within(life.root).queryByRole('group', { name: group });
  const item =
    options && within(options).queryByRole('menuitemradio', { name: persona });
  // Closes the menu again when the persona is not offered.
  await click(item ?? menuButton);
  return item ? life.navigated() : undefined;
}

const shopRow: PageRow = {
  page: 'Shop',
  Page: ShopSitePage,
  path: '/shop/',
  contract: contracts.ecommerce,
  extras: shopExtras,
  reducedMotion: false,
  interact: async (root) => {
    await search(root);
    await order(root);
  },
};

const mediaRow: PageRow = {
  page: 'Media',
  Page: MediaPage,
  path: '/media/',
  contract: contracts.publisher,
  extras: mediaExtras,
  reducedMotion: false,
  interact: async (root) => {
    await search(root);
    await watch(root);
  },
};

// jsdom has no matchMedia; this one answers the reduced-motion query.
const reducedMotion = (media: string): MediaQueryList => ({
  matches: media.includes('prefers-reduced-motion: reduce'),
  media,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
});

afterEach(() => {
  document
    .querySelectorAll(`script[src="${WALKER_JS_URL}"]`)
    .forEach((script) => script.remove());
  Reflect.deleteProperty(window, 'matchMedia');
  localStorage.clear();
});

it.each([
  shopRow,
  mediaRow,
  { ...mediaRow, page: 'Media with reduced motion', reducedMotion: true },
])(
  '$page sends every contract event, each valid, and only its declared extras',
  async (row) => {
    if (row.reducedMotion) window.matchMedia = reducedMotion;
    // A visitor who accepted: the remembered choice replays at boot, so the
    // session source starts in storage mode.
    localStorage.setItem('consentState', 'accepted');
    const events: WalkerOS.Event[] = [];
    const unhandled: string[] = [];

    let life = await startLife(row, '', events);
    await row.interact(life.root);
    await resolveTags(life.root, unhandled);
    // Each switch reloads the page; the load after it logs in or signs up.
    for (const [group, persona] of [
      ['Log in as', 'Lisa Loyal'],
      ['Sign up as', 'Nina New'],
    ]) {
      const next = await choosePersona(life, group, persona);
      if (next === undefined) continue;
      await endLife(life);
      life = await startLife(row, next, events);
    }
    await endLife(life);

    expect(report(events, row.contract, row.extras, unhandled)).toStrictEqual({
      missing: [],
      invalid: [],
      repeating: [],
      unhandledTriggers: [],
      undeclaredExtras: [],
      unsentExtras: [],
    });
  },
);
