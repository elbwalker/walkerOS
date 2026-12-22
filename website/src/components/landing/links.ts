/** Section ids on the home page, the targets of `/#<id>` links. */
export const SECTION_ID = {
  why: 'why',
  flow: 'how-it-works',
  server: 'server-side',
  agent: 'agent',
  proof: 'proof',
  migrate: 'migrate',
  start: 'start',
  faq: 'faq',
  plans: 'plans',
  app: 'app',
} satisfies Record<string, string>;

/** Every internal route the landing, the navbar and the footer link to. */
export const ROUTES = {
  docs: '/docs/',
  playground: '/playground/',
  taggingPage: '/tagging/',
  skills: '/skills/',
  demos: '/demos/',
  services: `/#${SECTION_ID.plans}`,
  taggingMcp: '/docs/apps/mcp#walkerosmcp-source-browser-html-tagging-tools',
  quickstart: '/docs/getting-started/quickstart',
  plugin: '/docs/apps/mcp#claude-code-plugin',
  walkerjs: '/docs/getting-started/quickstart/walkerjs',
  tagging: '/docs/sources/web/browser/tagging/html-attributes',
  mapping: '/docs/mapping',
  destinations: '/docs/destinations',
  ga4: '/docs/destinations/web/gtag/ga4',
  metaPixel: '/docs/destinations/web/meta-pixel',
  consent: '/docs/guides/consent',
  storybook: '/docs/apps/storybook',
  session: '/docs/sources/web/session',
  dataLayer: '/docs/sources/web/dataLayer',
  flow: '/docs/getting-started/flow',
} satisfies Record<string, string>;

/** Every external URL the landing, the navbar, the footer and the announcement link to. */
export const EXTERNAL = {
  app: 'https://app.walkeros.io',
  github: 'https://github.com/elbwalker/walkerOS',
  releases: 'https://github.com/elbwalker/walkerOS/releases',
  license: 'https://github.com/elbwalker/walkerOS/blob/main/LICENSE',
  discussions: 'https://github.com/elbwalker/walkerOS/discussions',
  npm: 'https://www.npmjs.com/package/@walkeros/core',
  linkedin: 'https://www.linkedin.com/company/elbwalker/',
  storybook: 'https://storybook.walkeros.io/',
  about: 'https://www.elbwalker.com',
  services: 'https://www.elbwalker.com/services',
  privacy: 'https://www.elbwalker.com/legal/privacy/',
  imprint: 'https://www.elbwalker.com/legal/imprint/',
  talk: 'https://calendar.google.com/calendar/u/0/appointments/schedules/AcZssZ25Wb2VGGd0tgYcvwjx2bliKtzcI4u5cnwHoU83E0wUlulyTkldeWyt-7-NfoDj3t8k7PhSZ3ME',
  base: 'mailto:hello@elbwalker.com?subject=walkerOS%20Base%20SLA',
  premium: 'mailto:hello@elbwalker.com?subject=walkerOS%20Premium%20SLA',
  enterprise: 'mailto:hello@elbwalker.com?subject=walkerOS%20Enterprise%20SLA',
} satisfies Record<string, string>;
