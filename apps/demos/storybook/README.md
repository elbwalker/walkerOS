# walkerOS Storybook Demo

A demo of the walkerOS Storybook addon, for viewing and debugging the event
tracking of React components.

## Why Use the walkerOS Storybook Addon?

- Check that tracking works before deployment
- Build tracking directly into your component library
- Share tracking specifications with stakeholders in Storybook
- See walkerOS events in real time as you interact with components

## Quick Start

```bash
# Clone and install the monorepo
git clone https://github.com/elbwalker/walkerOS.git
cd walkerOS
npm install

# Build the demo's dependencies, explorer's design CSS among them
npx turbo run build --filter=@walkeros/storybook-demo...

# Start Storybook
cd apps/demos/storybook
npm run storybook
```

Visit `http://localhost:6006` and check the **walkerOS** addon panel to see live
tracking events.

## How It Works

### 1. Add the Addon to Your Storybook

```bash
npm install @walkeros/storybook-addon
```

Add to your `.storybook/main.ts`:

```typescript
export default {
  addons: ['@walkeros/storybook-addon'],
};
```

### 2. Create Components with walkerOS Tracking (optional)

Add tracking to your components using the `dataElb` prop pattern:

```tsx
import { createTrackingProps, type DataElb } from '../shared/tagger';

interface ButtonProps {
  label: string;
  dataElb?: DataElb; // Add walkerOS tracking prop
}

export const Button = ({ label, dataElb }: ButtonProps) => {
  // The tagger converts walkerOS config to HTML data attributes
  const trackingProps = createTrackingProps(dataElb);

  return <button {...trackingProps}>{label}</button>;
};
```

The tagger turns your tracking configuration into the `data-elb*` attributes
that walkerOS reads, so the component only spreads the result.

### 3. Configure Storybook Controls

Add `dataElb` controls to your stories:

```typescript
export default {
  component: Button,
  argTypes: {
    dataElb: {
      control: { type: 'object' },
      description: 'walkerOS tracking configuration',
    },
  },
};

export const Primary = {
  args: {
    label: 'Click me',
    dataElb: {
      entity: 'cta_button',
      action: 'click',
      data: { campaign: 'hero' },
    },
  },
};
```

### 4. Debug in Storybook

1. Open any story with walkerOS tracking
2. Navigate to the **walkerOS** addon panel
3. Interact with components to see live events
4. Inspect event data structure and validate tracking

## Demos and the Shared Kit

Every demo is a one-page example site for an industry, built from one shared
component kit and tagged through the typed tagger in `src/shared/tagger.ts`. The
kit is tagged once and reused everywhere; each demo adds the tagging of its own
parts.

```
src/
  shared/      the kit, stories under Shared/*
    atoms/       Badge, Button, Heading, Icon, Image, Input, Link, Price,
                 Select, StarRating, Text
    molecules/   BannerText, Dropdown, FilterChips, FormField,
                 LanguageToggle, NavLinks, SearchForm, ShareButton,
                 SocialLinks, StatusMessage, TaggedButton, UserSwitch
    organisms/   Footer (with the newsletter form), Header (with the search),
                 PromotionBanner
    templates/   OnePager: header, sections, footer; VirtualPage, a section
                 a feature gap below the one before
    consent/     ConsentBanner, the demo's consent tool beside every page
    language/    elbish(), toEnglish() and the text function useText()
    personas.ts  the demo users
    controls.ts  DemoControls, what a page needs from whoever runs it
    extras.ts    the events every page sends beyond its contract, with why
    references.ts  references(prefix), one reference per key per page load
    shown.ts     shown(value), a tagged value as the page shows it
  demos/
    shop/      the static tagging demo as a shop (stories under Shop/*)
    media/     a streaming site (stories under Media/*)
    careers/   a career site (stories under Careers/*)
    leadgen/   a lead generation site (stories under Leadgen/*)
    saas/      a SaaS product's site (stories under SaaS/*)
    travel/    a travel booking site (stories under Travel/*)
```

- **Shop** (`src/demos/shop`): a shop as one page in the order of a funnel:
  promotion, recommendations (with `data-elbobserve` and "Add product"), product
  detail, cart, checkout (delivery and payment choices) and the order, which
  shows once "Confirm order" is pressed and offers "Cancel order". It sends
  every event of the base and ecommerce contracts. `Shop/Pages/Shop` shows the
  whole page.
- **Media** (`src/demos/media`): a streaming site with a hero promotion, content
  carousels, a Kids promotion, "Add row" (untagged, ground for live tagging) and
  a Watch section with a video player and Share. It sends every event of the
  base and publisher contracts. `Media/Pages/Media` shows the whole page.
- **Careers** (`src/demos/careers`): a career site with a Career Day promotion,
  "Arrive from" links that add campaign parameters, a job board with level,
  location and company filters, a job ad whose apply box shows the application
  reference, and the application form, which opens once "Apply now" is pressed;
  three jobs hand over to a form the applicant tracking system hosts. It sends
  every event of the base and recruiting contracts. `Careers/Pages/Careers`
  shows the whole page.
- **Lead gen** (`src/demos/leadgen`): a robot maker's site with an Open House
  promotion, customer stories with an industry filter, a "Talk to us" form that
  sends the lead with its id, and the company account, which opens on the load
  after "Sign up as" Nina New and joins her events on every load. It sends every
  event of the base and leadgen contracts; the won deal is the CRM's, in the
  server contract `sales`. `Leadgen/Pages/Leadgen` shows the whole page.
- **SaaS** (`src/demos/saas`): a planning tool's site with a free-trial
  promotion, templates with a team filter, three plans, a trial form that sends
  the plan on trial, and the product's billing settings, where "Start
  subscription" reveals the subscription and a cancel form beside it. Each
  persona with a company account carries it on every load. It sends every event
  of the base and saas contracts. `SaaS/Pages/SaaS` shows the whole page.
- **Travel** (`src/demos/travel`): a travel site with a City breaks promotion,
  six offers with a location filter, the offer's page with "Add to trip" and
  "Book now", and the booking, which opens once "Book now" is pressed and hands
  its booking number over in a hidden field; "Confirm booking" shows the
  confirmation. It sends every event of the base and travel contracts.
  `Travel/Pages/Travel` shows the whole page.

Every story carries the name of its demo in its `tags` (`shop`, `media`,
`careers`, `leadgen`, `saas` or `travel`; the kit's stories carry `shop` and
`media`), so the sidebar's tag filter shows one demo. [story.md](./story.md)
lists every component.

### Add an Industry Demo

1. Create `src/demos/<industry>/` with `data.ts` (its copy, in English, and its
   section anchors) and its own molecules and organisms, tagged with
   `createTrackingProps`.
2. Build the page from the kit: `OnePager` with the shared `Header` (your
   `links`, `<HeaderControls controls={controls} />`, your `extras`), your
   sections (each in a container with the id its anchor points at) and the
   shared `Footer`. The page takes `DemoPageProps` and wraps itself in
   `<LanguageProvider language={controls.language}>`. It renders no consent:
   whoever runs it (the site boot, `StoryPage` in stories) puts the
   `ConsentBanner` beside it.
3. Show every visible string through `const t = useText()`: copy, labels, `alt`,
   `aria-label`. Tag values use the untranslated data.
4. Add a page story that renders `<StoryPage Page={YourPage} />`, tag every
   story with the demo's name, and add a language test like
   `src/demos/shop/language.test.tsx`.
5. Add `src/demos/<industry>/extras.ts` (`{ ...kitExtras }` plus any event the
   page sends beyond its contract, each with why) and a row in
   `src/site/contract.test.tsx` with the page's contract. The test boots the
   page as the site does, runs walkerOS's browser and session sources against
   it, resolves every tag and fails on a contract event the page never sends, on
   an invalid one, on a plan event that repeats while scrolling, and on an extra
   the page does not declare.

### Demo Users

The header's `UserSwitch` picks a demo user: "Log in as" Lisa Loyal or Sam
Sales, "Sign up as" Nina New, or Anonymous. Its root tags the user as
`data-elbuser`, which the browser source reads before the page view:

| Persona    | `?user=` | Switch  | `data-elbuser`                                     |
| ---------- | -------- | ------- | -------------------------------------------------- |
| Anonymous  | none     | none    | no attribute                                       |
| Lisa Loyal | `lisa`   | log in  | `id:lisa-loyal;email:lisa@example.com;segment:vip` |
| Sam Sales  | `sam`    | log in  | `id:sam-sales;email:sam@example.com`               |
| Nina New   | `nina`   | sign up | `id:nina-new;email:nina@example.com`               |

Sam and Nina have no `segment` key on purpose: written as `segment:undefined` it
would arrive as the string "undefined". On the demo site a switch reloads the
page with `?user=<key>&auth=login` or `&auth=signup`; the boot reads `auth` once
and drops it from the address before the first render, and on that one load the
switch's root also carries `data-elb="user"`, `data-elbaction="load:login"` (or
`load:signup`) and `data-elb-user="method:password"`, so the page sends
`user login` or `user signup` as a real site does after a login. A reload or a
copied link sends neither again. In a story the switch only re-renders and sends
nothing.

### English and Elbish

The `LanguageToggle` switches the page between English and Elbish, a playful
language made by a fixed letter table: vowels rotate (a to e, e to i and so on),
consonants move one step, case stays, and digits, symbols and other letters pass
unchanged. `toEnglish(elbish(text))` always gives the text back. Only visible
text changes: tag attributes never do, so a static value stays English while a
value read with `#innerText` (the promotion's name) carries the Elbish text. The
toggle sends the page language as the `language` global. Its own labels, the
persona names and system notices are never translated, so the way back and what
went wrong always read.

### Consent

`src/shared/consent/` is the demo's one consent tool, `ConsentBanner`: the only
code that sends `walker consent` or knows the choice. Whoever runs a page
renders it beside the page, as a CMP script sits beside a real site: the site
boot and `StoryPage`. No page, component or tag reads consent; anything
consent-dependent is gated by walkerOS itself.

Accept sends `walker user { device: <id> }` with a short random device id (made
once, reused until a Decline) and
`walker consent { functional: true, marketing: true }`. Decline sends
`walker user { device: undefined, session: undefined }` first, so no later event
carries an id of the storage session, then
`walker consent { functional: false, marketing: false }`, and deletes the
session source's `elbDeviceId` and `elbSessionId` and its own `demoDeviceId`
from `localStorage`, as a consent tool deletes its cookies on revoke; the
session source then keeps its session in the window and writes nothing, and a
later Accept gets a new device id. Reset forgets the choice and sends nothing.
Consent never sets `user.id`: the demo user owns it. A choice replaced while its
first command is on the way sends no second command. A command that does not
reach walkerOS shows as a notice in the banner. In stories the choice lives in
story state; with `persist` (the demo site) the choice and the device id are
kept in `localStorage` (`consentState`, `demoDeviceId`) and applied again on
load. The banner is sticky at the bottom and rests below the footer at the end
of the page, so no page needs room for it.

## Demo Site

The same package builds the demo pages that walkeros.io serves under `demos/`:
one HTML entry per page, no client-side routing, every asset URL relative (Vite
`base: './'`), so the pages work under any path prefix, PR previews included.

| Path on walkeros.io | Entry                | What it is        |
| ------------------- | -------------------- | ----------------- |
| `/demos/shop/`      | `shop/index.html`    | the Shop page     |
| `/demos/media/`     | `media/index.html`   | the Media page    |
| `/demos/careers/`   | `careers/index.html` | the Careers page  |
| `/demos/leadgen/`   | `leadgen/index.html` | the Lead gen page |
| `/demos/saas/`      | `saas/index.html`    | the SaaS page     |
| `/demos/travel/`    | `travel/index.html`  | the Travel page   |

`/demos/` itself is the website's Demos page, which frames these pages. This
Storybook stays at `storybook.walkeros.io` (`storybook.yml`).

`src/site/boot.tsx` runs a demo page (`bootDemo`):

- It defines the `elb` queue of the static tagging demo first, so consent and
  user commands made before walker.js runs wait in `window.elbLayer`.
- It reads the demo user from `?user=`; switching the user reloads the page with
  the new `?user=` and `auth=`, which it drops before the first render. The
  language is page state and switches live.
- It loads walker.js (`src/site/walkerjs.ts`, the managed bundle of the app flow
  "Tagging demo") after the first render, so `data-elbuser` and every tagged
  element are in the DOM when it runs.
- If walker.js does not load, the page says "walkerOS didn't load: this page
  sends no events."
- It renders the consent banner beside the page; the banner remembers its choice
  in `localStorage`.

A new demo is one more entry: `<demo>/index.html`, `src/site/<demo>.tsx` calling
`bootDemo(<Demo>Page, pageRoot(document))`, one line in `vite.config.ts` and one
in `website/scripts/copy-demos.mjs` (`DEMO_PAGES`).

## Design System

Both libraries are styled only from the walkerOS design system, which lives in
`@walkeros/explorer` (a dependency of this package). `src/index.css` imports
`@walkeros/explorer/design/tailwind.css` and
`@walkeros/explorer/design/base.css`, and the Storybook toolbar switches between
the dark (default) and the light theme. `npm run lint` runs
`walkeros-design-check` over `src` and `.storybook`.

The design CSS is read from explorer's built `dist`. In a fresh clone, build it
before `npm run storybook`, `npm run build-storybook` or `npm run build`: run
`npx turbo run build --filter=@walkeros/storybook-demo...` from the repository
root (or build `apps/explorer`). A job that builds this Storybook does the same.
A standalone `npm install` of this package, outside the monorepo, needs an
`@walkeros/explorer` release that ships the design exports.

## Key Features

- Events appear as you interact with components
- A JSON view shows every event property
- Events refresh when you change component props
- Components take their tracking through the `dataElb` prop

## Useful Commands

```bash
npm run storybook        # Start development server
npm run build-storybook  # Build static version
npm run dev              # Start the demo pages (/shop/, /media/, /careers/, /leadgen/, /saas/, /travel/)
npm run build            # Build the demo pages into dist/
npm run preview          # Serve dist/
npm test                 # Contract, language, personas, consent, boot and component tests
```

## Deploy

The demo pages ship with the website, and the website's deploy also puts them on
`tagging.walkeros.io`:

- `website/turbo.json` makes the website `build` depend on this package's
  `build`.
- The website's `build` script runs `scripts/copy-demos.mjs` after
  `docusaurus build`. It copies this package's `dist/` (the pages, their assets
  and the favicon) into `website/build/demos/`, never over the Demos page at
  `demos/index.html`, and fails the build when the demo build is missing.
- `website.yml` also runs on changes under `apps/demos/storybook/`. On `main` it
  uploads the same `dist/` with this package's root `index.html` to
  `tagging.walkeros.io`.

This Storybook deploys through `storybook.yml` to `storybook.walkeros.io`.

The app flow "Tagging demo" must allow the origin `https://www.walkeros.io` next
to `https://tagging.walkeros.io`. Its server flow answers cross-origin requests
only from the origins it allows, so without it every event sent from the demo
pages after Accept is blocked.

`tagging.walkeros.io` is the app's preview sandbox (`DEMO_SITE_URL`). The app
opens its root with `?elbPreview=<grant>`; the root `index.html` forwards to
`shop/` keeping the query, so the grant reaches the shop's walker.js. Never add
`www.walkeros.io` to the app's preview allowlist: the "Tagging demo" bundle
accepts any project's preview code.

## Learn More

- [walkerOS Documentation](https://www.walkeros.io/docs)
- [Storybook Addon Source](../../storybook-addon/)
- [walkerOS GitHub](https://github.com/elbwalker/walkerOS)
