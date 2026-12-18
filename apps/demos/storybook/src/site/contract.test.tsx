import { act, fireEvent, within } from '@testing-library/react';
import type { ComponentType } from 'react';
import type { Root } from 'react-dom/client';
import {
  defaultContracts,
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
import { CareersPage } from '../demos/careers';
import { extras as careersExtras } from '../demos/careers/extras';
import { LeadgenPage } from '../demos/leadgen';
import { extras as leadgenExtras } from '../demos/leadgen/extras';
import { MediaPage } from '../demos/media';
import { extras as mediaExtras } from '../demos/media/extras';
import { SaasPage, subscription } from '../demos/saas';
import { extras as saasExtras } from '../demos/saas/extras';
import { extras as shopExtras } from '../demos/shop/extras';
import { TravelPage } from '../demos/travel';
import { extras as travelExtras } from '../demos/travel/extras';
import type { DemoPageProps } from '../shared/controls';
import { bootDemo } from './boot';
import { ShopSitePage } from './pages';
import { WALKER_JS_URL, currentElb } from './walkerjs';

const contracts = resolveContracts(defaultContracts);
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
const examples = Object.entries(defaultContracts).flatMap(
  ([contract, rule]) => [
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
  ],
);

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

// A video event names its video by id or url, as the publisher contract says.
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
// an undeclared extra; upgrade when getAllEvents keeps triggers with a
// parameter.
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

// Clicks "Start subscription" in Billing, which reveals the subscription and
// its cancel form.
async function subscribe(root: HTMLElement) {
  const button = within(root).queryByRole('button', {
    name: 'Start subscription',
  });
  if (button) await click(button);
  await flush();
}

// Clicks "Book now" on the offer the page shows, then "Confirm booking".
async function book(root: HTMLElement) {
  const bookNow = within(root).queryByRole('link', { name: 'Book now' });
  if (bookNow) await click(bookNow);
  const confirm = within(root).queryByRole('button', {
    name: 'Confirm booking',
  });
  if (confirm) await click(confirm);
  await flush();
}

// Clicks "Apply now" on the job the ad shows.
async function apply(root: HTMLElement) {
  const applyNow = within(root).queryByRole('link', { name: 'Apply now' });
  if (applyNow) await click(applyNow);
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

const careersRow: PageRow = {
  page: 'Careers',
  Page: CareersPage,
  path: '/careers/',
  contract: contracts.recruiting,
  extras: careersExtras,
  reducedMotion: false,
  interact: async (root) => {
    await search(root);
    await apply(root);
  },
};

const leadgenRow: PageRow = {
  page: 'Lead gen',
  Page: LeadgenPage,
  path: '/leadgen/',
  contract: contracts.leadgen,
  extras: leadgenExtras,
  reducedMotion: false,
  interact: search,
};

const saasRow: PageRow = {
  page: 'SaaS',
  Page: SaasPage,
  path: '/saas/',
  contract: contracts.saas,
  extras: saasExtras,
  reducedMotion: false,
  interact: async (root) => {
    await search(root);
    await subscribe(root);
  },
};

const travelRow: PageRow = {
  page: 'Travel',
  Page: TravelPage,
  path: '/travel/',
  contract: contracts.travel,
  extras: travelExtras,
  reducedMotion: false,
  interact: async (root) => {
    await search(root);
    await book(root);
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

// jsdom does not scroll; an in-page link calls window.scrollTo.
beforeEach(() => {
  jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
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
  careersRow,
  leadgenRow,
  saasRow,
  travelRow,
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

// The ids of the events of one name, each once.
const idsOf = (
  events: WalkerOS.Event[],
  name: string,
  idOf: (event: WalkerOS.Event) => WalkerOS.Property | undefined,
) => [...new Set(events.filter((event) => event.name === name).map(idOf))];

const nestedApplication = (event: WalkerOS.Event) =>
  event.nested.find(({ entity }) => entity === 'application')?.data;

it('Careers hands one application reference to job apply, application start and application submit', async () => {
  const events: WalkerOS.Event[] = [];
  const life = await startLife(careersRow, '', events);
  await apply(life.root);
  await resolveTags(life.root, []);
  const field = life.root.querySelector('input[name="reference"]');
  const reference = field instanceof HTMLInputElement ? field.value : undefined;
  await endLife(life);

  // A reference of digits would arrive as a number and miss the join.
  expect(reference).toEqual(expect.stringMatching(/^ap_[0-9a-z]{8}$/));
  expect({
    apply: idsOf(events, 'job apply', (event) => nestedApplication(event)?.id),
    start: idsOf(events, 'application start', (event) => event.data.id),
    submit: idsOf(events, 'application submit', (event) => event.data.id),
  }).toEqual({ apply: [reference], start: [reference], submit: [reference] });
});

it('job view nests no application', async () => {
  const events: WalkerOS.Event[] = [];
  const life = await startLife(careersRow, '', events);
  await resolveTags(life.root, []);
  await endLife(life);

  const views = events.filter((event) => event.name === 'job view');
  expect(views).not.toHaveLength(0);
  expect(
    views.flatMap((view) => view.nested.map(({ entity }) => entity)),
  ).not.toContain('application');
});

it('job share carries method link and job view no method', async () => {
  const events: WalkerOS.Event[] = [];
  const life = await startLife(careersRow, '', events);
  await resolveTags(life.root, []);
  await endLife(life);

  const methodOf = (event: WalkerOS.Event) => event.data.method;
  expect({
    share: idsOf(events, 'job share', methodOf),
    view: idsOf(events, 'job view', methodOf),
  }).toEqual({ share: ['link'], view: [undefined] });
});

it('ATS jobs hand over the reference and send no form events', async () => {
  const events: WalkerOS.Event[] = [];
  const life = await startLife(careersRow, '', events);
  const card = within(life.root)
    .getByRole('heading', { name: 'Medical Technician' })
    .closest('li');
  if (!card) throw new Error('The job board has no Medical Technician card.');
  await click(within(card).getByRole('link', { name: 'View job' }));
  const applyNow = within(life.root).getByRole('link', { name: 'Apply now' });
  // jsdom never leaves the page for another site, so the proof that the
  // browser stays is the cancelled click.
  let followed: boolean | undefined;
  await act(async () => {
    followed = fireEvent.click(applyNow);
  });
  await flush();
  const caption = within(life.root).queryByText(
    /^Simulates the hand-over to a form the applicant tracking system hosts/,
  );
  await endLife(life);

  const applies = events.filter((event) => event.name === 'job apply');
  const handedOver = applies.map(nestedApplication);
  expect(applies.map((event) => event.data.id)).toEqual(['J-1008']);
  expect(handedOver).toEqual([
    { id: expect.stringMatching(/^ap_/), method: 'ats' },
  ]);
  expect(applyNow.getAttribute('href')).toBe(
    `https://ats.example.com/apply/J-1008?ref=${handedOver[0]?.id}`,
  );
  expect(followed).toBe(false);
  expect(caption).not.toBeNull();
  expect(events.map((event) => event.name)).not.toContain('application start');
});

it('Lead gen hands one lead id to lead submit and the hidden reference field', async () => {
  const events: WalkerOS.Event[] = [];
  const life = await startLife(leadgenRow, '', events);
  await resolveTags(life.root, []);
  const field = life.root.querySelector('input[name="reference"]');
  const leadId = field instanceof HTMLInputElement ? field.value : undefined;
  await endLife(life);

  // An id of digits would arrive as a number and miss the join with the CRM.
  expect(leadId).toEqual(expect.stringMatching(/^lead_[0-9a-z]{8}$/));
  expect(idsOf(events, 'lead submit', (event) => event.data.id)).toEqual([
    leadId,
  ]);
});

// One page load per search, as the site opens it; not deduplicated, so a
// second account create on one load shows.
it.each([
  { search: '', created: [] },
  { search: '?user=lisa&auth=login', created: [] },
  { search: '?user=nina&auth=signup', created: ['acc_4x7k2m9q'] },
  { search: '?user=nina', created: [] },
])(
  'Lead gen on $search creates the accounts $created, once each',
  async ({ search, created }) => {
    const events: WalkerOS.Event[] = [];
    const life = await startLife(leadgenRow, search, events);
    await endLife(life);

    expect(
      events
        .filter((event) => event.name === 'account create')
        .map((event) => event.data.id),
    ).toEqual(created);
  },
);

it.each([
  { search: '', accounts: [undefined] },
  { search: '?user=lisa&auth=login', accounts: [undefined] },
  { search: '?user=nina&auth=signup', accounts: ['acc_4x7k2m9q'] },
  { search: '?user=nina', accounts: ['acc_4x7k2m9q'] },
])(
  'the company account rides every page view of its user, from the signup on ($search)',
  async ({ search, accounts }) => {
    const events: WalkerOS.Event[] = [];
    const life = await startLife(leadgenRow, search, events);
    await endLife(life);

    expect(idsOf(events, 'page view', (event) => event.user.account)).toEqual(
      accounts,
    );
  },
);

// The page sends the billing system's own id, so start and cancel join it.
it('SaaS hands one subscription id to subscription start and subscription cancel', async () => {
  const events: WalkerOS.Event[] = [];
  const life = await startLife(saasRow, '', events);
  await subscribe(life.root);
  await resolveTags(life.root, []);
  await endLife(life);

  const idOf = (event: WalkerOS.Event) => event.data.id;
  expect({
    start: idsOf(events, 'subscription start', idOf),
    cancel: idsOf(events, 'subscription cancel', idOf),
  }).toEqual({ start: [subscription.id], cancel: [subscription.id] });
});

it('SaaS sends no subscription event before Start subscription', async () => {
  const events: WalkerOS.Event[] = [];
  const life = await startLife(saasRow, '', events);
  await resolveTags(life.root, []);
  await endLife(life);

  expect(events.map((event) => event.entity)).not.toContain('subscription');
});

it('subscription start nests its plan and nothing else', async () => {
  const events: WalkerOS.Event[] = [];
  const life = await startLife(saasRow, '', events);
  await subscribe(life.root);
  await resolveTags(life.root, []);
  await endLife(life);

  const starts = events.filter((event) => event.name === 'subscription start');
  expect(starts).not.toHaveLength(0);
  expect(
    starts.map((start) => start.nested.map(({ entity }) => entity)),
  ).toEqual(starts.map(() => ['plan']));
});

it('the picked plan and its price reach trial start and subscription start', async () => {
  const events: WalkerOS.Event[] = [];
  const life = await startLife(saasRow, '', events);
  const card = within(life.root)
    .getByRole('heading', { name: 'Starter' })
    .closest('li');
  if (!card) throw new Error('The pricing table has no Starter card.');
  await click(within(card).getByRole('link', { name: 'Start free trial' }));
  await subscribe(life.root);
  await resolveTags(life.root, []);
  await endLife(life);

  const planOf = (event: WalkerOS.Event) =>
    event.nested.find(({ entity }) => entity === 'plan')?.data.id;
  expect(idsOf(events, 'trial start', planOf)).toEqual(['starter']);
  expect(
    events
      .filter((event) => event.name === 'subscription start')
      .map((event) => ({ plan: planOf(event), value: event.data.value })),
  ).toEqual([{ plan: 'starter', value: 9 }]);
});

// Lisa and Sam share one company account; Nina's is new. Every load counts,
// not only the one after the switch.
it.each([
  { search: '', accounts: [undefined] },
  {
    search: '?user=lisa&auth=login',
    accounts: ['0e8c78ea9d97a7b8185e8632'],
  },
  { search: '?user=sam', accounts: ['0e8c78ea9d97a7b8185e8632'] },
  {
    search: '?user=nina&auth=signup',
    accounts: ['a3f9c2e71b4d8065f2c9e1d7'],
  },
  { search: '?user=nina', accounts: ['a3f9c2e71b4d8065f2c9e1d7'] },
])(
  'SaaS sends the company account on every page view of its persona ($search)',
  async ({ search, accounts }) => {
    const events: WalkerOS.Event[] = [];
    const life = await startLife(saasRow, search, events);
    await endLife(life);

    expect(idsOf(events, 'page view', (event) => event.user.account)).toEqual(
      accounts,
    );
  },
);

it('Travel hands one booking number to booking start, the booking form and booking complete', async () => {
  const events: WalkerOS.Event[] = [];
  const life = await startLife(travelRow, '', events);
  await click(within(life.root).getByRole('link', { name: 'Book now' }));
  const field = life.root.querySelector('input[name="booking"]');
  const bookingNumber =
    field instanceof HTMLInputElement ? field.value : undefined;
  await click(
    within(life.root).getByRole('button', { name: 'Confirm booking' }),
  );
  await resolveTags(life.root, []);
  await endLife(life);

  // A booking number of digits would arrive as a number and miss the join.
  expect(bookingNumber).toEqual(expect.stringMatching(/^bk_[0-9a-z]{8}$/));
  const idOf = (event: WalkerOS.Event) => event.data.id;
  expect({
    start: idsOf(events, 'booking start', idOf),
    complete: idsOf(events, 'booking complete', idOf),
  }).toEqual({ start: [bookingNumber], complete: [bookingNumber] });
});

// The action box is a sibling of the offer's body and holds its two scopes
// side by side, so no event around it carries another's entity.
it.each(['offer view', 'itinerary add', 'booking start'])(
  '%s nests no entity',
  async (name) => {
    const events: WalkerOS.Event[] = [];
    const life = await startLife(travelRow, '', events);
    await resolveTags(life.root, []);
    await endLife(life);

    const sent = events.filter((event) => event.name === name);
    expect(sent).not.toHaveLength(0);
    expect(sent.flatMap((event) => event.nested)).toEqual([]);
  },
);
