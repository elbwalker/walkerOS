import type { Config, Plugin } from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import type { PluginOptions as LlmsTxtOptions } from '@signalwire/docusaurus-plugin-llms-txt';
import { join } from 'path';
import { version as coreVersion } from '../packages/core/package.json';
// The site's own version, kept in lockstep with every @walkeros/* package by
// the changesets "fixed" group. Reading it here rather than from core keeps
// the version in the same file that triggers the website deploy, whose push
// filter watches website/**.
import { version as walkerosVersion } from './package.json';
import restoreExpressionIndent from './src/remark/restore-expression-indent';
import flowSnippets from './src/remark/flow-snippets';
import exportDropComments from './src/rehype/export-drop-comments';
import exportFlowSnippets from './src/rehype/export-flow-snippets';
import normalizeExportLinks from './src/remark/normalize-export-links';
import prependExportContext from './src/remark/prepend-export-context';
import { prismTheme } from './src/prism-theme';
import { EXTERNAL, ROUTES } from './src/components/landing/links';
import {
  fontSans,
  vizBg,
  vizBorder,
  vizCodeBg,
  vizFg,
  vizFg2,
  vizSurface,
} from '@walkeros/explorer/design';

const baseUrl = process.env.DOCUSAURUS_BASEURL || '/';
const repositoryRoot = join(__dirname, '..');

const LEGAL_PATHS = [
  'privacy',
  'imprint',
  ...[
    'terms',
    'dpa',
    'switching',
    'data-location',
    'data-export-register',
    'price-list',
  ].flatMap((doc) => [doc, `${doc}/v1`]),
];

const vars = {
  github: 'https://github.com/elbwalker/walkerOS/',
  linkedin: 'https://www.linkedin.com/company/elbwalker/',
  site: 'https://www.walkeros.io',
  npm: 'https://www.npmjs.com/org/walkeros',
};

/** A Product menu entry: its name and what it is for, in two lines. */
const productItem = (name: string, text: string): string =>
  `<span class="product-menu__name">${name}</span><span class="product-menu__text">${text}</span>`;

// The llms.txt header is a single blockquote: the plugin writes one `> ` in
// front of `siteDescription` and nothing else, so a multi-paragraph preamble
// carries its own continuation markers.
//
// Keep it short and factual. It is the first thing a model reads about
// walkerOS, and its job is to correct the two things a training corpus gets
// wrong: the package namespace, and what category the project is in.
const llmsTxtPreamble = [
  'Privacy-first, composable event data collection (Source → Collector → Destination).',
  'Current namespace: packages are published under `@walkeros/*` and the command line binary is `walkeros`. `@elbwalker/*` package names are historical; `@walkeros/walker.js` is the default, most basic setup that translates HTML attributes into `dataLayer.push` calls.',
  'walkerOS is not a product analytics tool, not a consent management platform, and not a business intelligence layer. It collects events and routes them to those tools.',
  `To prove an integration works without calling a real endpoint, run \`walkeros push flow.json --event '{"name":"product add"}' --simulate destination.NAME\`. It runs the flow and reports what the destination would have sent.`,
  `Canonical index: ${vars.site}/llms.txt. Generated ${new Date().toISOString().slice(0, 10)}.`,
].join('\n>\n> ');

const config: Config = {
  title: 'walkerOS',
  tagline: 'Open-source event data collection platform',
  favicon: 'img/favicon.png',

  // Build optimizations - reduces memory usage and build time significantly
  // See: https://docusaurus.io/blog/releases/3.8
  future: {
    v4: {
      removeLegacyPostBuildHeadAttribute: true,
    },
    faster: {
      swcJsLoader: true, // Use SWC instead of Babel
      swcJsMinimizer: true, // Use SWC instead of Terser (less memory)
      swcHtmlMinimizer: true, // Use SWC for HTML minification
      lightningCssMinimizer: true, // Use Lightning CSS instead of cssnano
      rspackBundler: false, // Disabled: Rspack has issues with npm workspace symlinks in dev mode
      mdxCrossCompilerCache: true, // Compile MDX only once
    },
  },

  // Set the production url of your site here.
  // Keep this a plain string literal matching `vars.site`: the LLM export guard
  // reads the value straight out of this file rather than importing the config,
  // so a reference here leaves it with no url to check links against.
  url: 'https://www.walkeros.io',
  // Set the /<baseUrl>/ pathname under which your site is served
  // For GitHub pages deployment, it is often '/<projectName>/'
  baseUrl,

  // GitHub pages deployment config.
  // If you aren't using GitHub pages, you don't need these.
  organizationName: 'elbwalker', // Usually your GitHub org/user name.
  projectName: 'walkerOS', // Usually your repo name.

  onBrokenLinks: 'throw',

  customFields: {
    coreVersion,
    walkerosVersion,
  },

  // Even if you don't use internationalization, you can use this field to set
  // useful metadata like html lang. For example, if your site is Chinese, you
  // may want to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  markdown: {
    mermaid: true,
    hooks: {
      onBrokenMarkdownLinks: 'warn',
    },
  },

  // Site-wide head tags. Everything here is published, machine-read copy, so it
  // states facts about the project and nothing else.
  headTags: [
    // Docusaurus emits og:title, og:description, og:image, og:url and og:locale
    // from the theme, but never og:type.
    {
      tagName: 'meta',
      attributes: {
        property: 'og:type',
        content: 'website',
      },
    },
    // llms.txt v2 discovery: the index that describes this site. The per-page
    // `rel="alternate" type="text/markdown"` half is emitted from the doc item
    // itself, since only doc routes have a Markdown companion.
    {
      tagName: 'link',
      attributes: {
        rel: 'describedby',
        href: `${vars.site}/llms.txt`,
      },
    },
    {
      tagName: 'script',
      attributes: {
        type: 'application/ld+json',
      },
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Organization',
            '@id': `${vars.site}/#organization`,
            name: 'elbwalker GmbH',
            url: 'https://www.elbwalker.com',
            email: 'hello@elbwalker.com',
            address: {
              '@type': 'PostalAddress',
              streetAddress: 'Gerhofstraße 1-3',
              postalCode: '20354',
              addressLocality: 'Hamburg',
              addressCountry: 'DE',
            },
            sameAs: ['https://github.com/elbwalker', vars.linkedin],
          },
          {
            '@type': 'SoftwareApplication',
            name: 'walkerOS',
            description:
              'Open source event data collection. Sources capture events, a collector processes them, and destinations route them to analytics and marketing tools.',
            url: vars.site,
            applicationCategory: 'DeveloperApplication',
            operatingSystem: 'Browser, Node.js',
            license: 'https://opensource.org/licenses/MIT',
            publisher: { '@id': `${vars.site}/#organization` },
            sameAs: [vars.github, vars.npm],
          },
        ],
      }),
    },
  ],

  themes: [
    '@docusaurus/theme-live-codeblock',
    '@docusaurus/theme-mermaid',
    [
      require.resolve('@easyops-cn/docusaurus-search-local'),
      {
        hashed: true,
        language: ['en'],
        docsRouteBasePath: '/docs',
        indexPages: false,
        searchContextByPaths: ['docs'],
        hideSearchBarWithNoSearchContext: true,
      },
    ],
  ],

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          // MDX eats up to two leading spaces per line inside a JSX attribute
          // expression, which flattens every nested snippet written as
          // `<CodeSnippet code={`...`} />`. Put that indentation back before
          // any other plugin sees the tree.
          // <FlowSlice>, <FlowExample> and the recipe tags resolve against
          // flow-complete.json and the recipe files at build time, so a page
          // ships only its own slices.
          beforeDefaultRemarkPlugins: [
            restoreExpressionIndent,
            [
              flowSnippets,
              {
                flowFile:
                  require.resolve('@walkeros/cli/examples/flow-complete.json'),
                root: repositoryRoot,
                baseUrl,
              },
            ],
          ],
          // Please change this to your repo.
          // Remove this to remove the "edit this page" links.
          editUrl: `${vars.github}edit/main/website/`,
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
        sitemap: {
          changefreq: 'weekly',
          priority: 0.5,
          ignorePatterns: ['/tags/**'],
          filename: 'sitemap.xml',
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    colorMode: {
      defaultMode: 'dark',
      disableSwitch: false,
    },
    autoCollapsedSidebar: true,
    docs: {
      sidebar: {
        autoCollapseCategories: true,
        hideable: true,
      },
    },
    image: 'img/elbwalker_socialcard.png',
    announcementBar: {
      id: 'walkeros-app',
      content: `New: the walkerOS app for teams · <a href="${EXTERNAL.talk}">Book a demo</a>`,
      isCloseable: true,
    },
    navbar: {
      logo: {
        alt: 'walkerOS logo',
        src: 'img/walkerOS_logo.svg',
      },
      items: [
        {
          type: 'dropdown',
          label: 'Product',
          position: 'left',
          className: 'product-menu',
          items: [
            {
              type: 'html',
              className: 'product-menu__group',
              value: 'Open source',
            },
            {
              to: ROUTES.taggingPage,
              className: 'product-menu__item',
              html: productItem(
                'Design system tagging',
                'Tag a component once. Every page is tracked.',
              ),
            },
            {
              type: 'html',
              className: 'product-menu__group',
              value: 'For teams',
            },
            {
              href: EXTERNAL.app,
              className: 'product-menu__item',
              html: productItem(
                'walkerOS app',
                'Plan, Pipeline and Observe for teams.',
              ),
            },
          ],
        },
        {
          type: 'docSidebar',
          sidebarId: 'docsSidebar',
          position: 'left',
          label: 'Documentation',
        },
        { to: ROUTES.playground, label: 'Playground', position: 'left' },
        {
          type: 'docSidebar',
          sidebarId: 'skillsSidebar',
          docsPluginId: 'skills',
          position: 'left',
          label: 'Skills',
        },
        // href, not to: a `to` item is a router NavLink, and '/' (the path of
        // '/#plans') would mark it active on every page.
        { href: ROUTES.services, label: 'Services', position: 'left' },
        { href: EXTERNAL.github, label: 'GitHub', position: 'right' },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Products',
          items: [
            { label: 'Tagging', to: ROUTES.taggingPage },
            { label: 'walkerOS app', href: EXTERNAL.app },
          ],
        },
        {
          title: 'Learn',
          items: [
            { label: 'Documentation', to: ROUTES.docs },
            { label: 'Playground', to: ROUTES.playground },
            { label: 'Demos', to: ROUTES.demos },
            { label: 'Storybook demo', href: EXTERNAL.storybook },
          ],
        },
        {
          title: 'Open source',
          items: [
            { label: 'GitHub', href: EXTERNAL.github },
            { label: 'npm', href: EXTERNAL.npm },
            { label: 'Changelog', href: EXTERNAL.releases },
            { label: 'License', href: EXTERNAL.license },
          ],
        },
        {
          title: 'Community',
          items: [
            { label: 'GitHub Discussions', href: EXTERNAL.discussions },
            { label: 'LinkedIn', href: EXTERNAL.linkedin },
          ],
        },
        {
          title: 'Company',
          items: [
            { label: 'About us', href: EXTERNAL.about },
            { label: 'Services', href: EXTERNAL.services },
            { label: 'Privacy Policy', href: EXTERNAL.privacy },
            { label: 'Imprint', href: EXTERNAL.imprint },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} elbwalker GmbH, Hamburg · hello@elbwalker.com`,
    },
    // Diagrams are visualisations: one dark palette in both colour modes.
    mermaid: {
      theme: { light: 'base', dark: 'base' },
      options: {
        themeVariables: {
          darkMode: true,
          background: vizBg,
          primaryColor: vizSurface,
          primaryTextColor: vizFg,
          primaryBorderColor: vizBorder,
          lineColor: vizFg2,
          secondaryColor: vizCodeBg,
          tertiaryColor: vizBg,
          tertiaryBorderColor: vizBorder,
          noteBkgColor: vizSurface,
          noteTextColor: vizFg,
          fontFamily: fontSans,
        },
      },
    },
    prism: {
      theme: prismTheme,
      darkTheme: prismTheme,
    },
  } satisfies Preset.ThemeConfig,

  plugins: [
    tailwindPlugin,
    devOverlayFilterPlugin,
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'skills',
        path: 'skills-generated',
        routeBasePath: 'skills',
        sidebarPath: './sidebarsSkills.ts',
        editUrl: `${vars.github}edit/main/skills/`,
      },
    ],
    [
      '@docusaurus/plugin-client-redirects',
      {
        // Inbound links from the walker.js era still arrive under the old
        // `clients/`, `collectors/`, `stacks/`, `utils/` and `consent_management/`
        // trees, forwarded here by www.elbwalker.com and docs.elbwalker.com.
        // The plugin fails the build when a `to` starting with `/` is not a real
        // route, so these stay honest as the docs move; an external `to` (the
        // legal pages below) is not checked.
        redirects: [
          // `/contact` is the path a reader or a crawler guesses for the legal
          // contact details. Forward it to the imprint rather than growing a
          // second contact surface that then drifts from it.
          {
            from: '/contact',
            to: EXTERNAL.imprint,
          },
          // The legal pages live on www.elbwalker.com; their old addresses here
          // stay valid for links in the app and in mails already sent.
          ...LEGAL_PATHS.map((path) => ({
            from: `/legal/${path}`,
            to: `https://www.elbwalker.com/legal/${path}/`,
          })),
          {
            from: '/docs/sources/web/session/detection',
            to: '/docs/sources/web/session',
          },
          {
            from: [
              '/docs/sources/walkerjs/installation/package',
              '/docs/clients/walkerjs/installation/npm',
              '/docs/collectors/web/installation/package',
            ],
            to: '/docs/sources/web/browser/commands#run',
          },
          {
            from: [
              '/docs/guides/consent/examples/cookiefirst',
              '/docs/consent_management/cookiefirst',
              '/docs/guides/consent_management/cookiefirst',
            ],
            to: '/docs/sources/web/cmps/cookiefirst',
          },
          {
            from: [
              '/docs/guides/consent/examples/cookiepro',
              '/docs/consent_management/cookiepro',
              '/docs/guides/consent_management/cookiepro',
            ],
            to: '/docs/sources/web/cmps/cookiepro',
          },
          {
            from: [
              '/docs/guides/consent/examples/usercentrics',
              '/docs/consent_management/usercentrics',
              '/docs/guides/consent_management/usercentrics',
            ],
            to: '/docs/sources/web/cmps/usercentrics',
          },
          {
            from: [
              '/docs/getting-started/stores',
              '/docs/stores/memory',
              '/docs/utils/storage',
            ],
            to: '/docs/stores',
          },
          {
            from: [
              '/docs/clients/walkerjs',
              '/docs/clients/walkerjs/installation',
              '/docs/clients/walkerjs/installation/cdn',
              '/docs/clients/walkerjs/installation/gtm',
              '/docs/clients/walkerjs/installation/script',
              '/docs/clients/walkerjs/versions',
              '/docs/clients/walkerjs/versions/2.1.3',
              '/docs/clients/walkerjs/versions/2.1.3/installation',
              '/docs/clients/walkerjs/versions/2.1.3/installation/gtm',
              '/docs/clients/walkerjs/versions/2.1.3/installation/npm',
              '/docs/clients/walkerjs/versions/2.1.3/installation/script',
              '/docs/sources/walkerjs',
              '/docs/sources/walkerjs/configuration',
              '/docs/sources/walkerjs/installation',
              '/docs/sources/walkerjs/installation/gtm',
              '/docs/sources/walkerjs/installation/script',
              '/docs/sources/walkerjs/versions',
              '/docs/sources/web/browser/configuration',
              '/docs/sources/web/browser/installation',
            ],
            to: '/docs/sources/web/browser',
          },
          {
            from: [
              '/docs/clients/walkerjs/commands',
              '/docs/clients/walkerjs/versions/2.1.3/commands',
              '/docs/sources/walkerjs/commands',
              '/docs/web/walkerjs/api',
            ],
            to: '/docs/sources/web/browser/commands',
          },
          {
            from: [
              '/docs/clients/walkerjs/tagging',
              '/docs/clients/walkerjs/trigger',
              '/docs/clients/walkerjs/versions/2.1.3/tagging',
              '/docs/sources/walkerjs/tagging',
              '/docs/sources/html-tagging',
              '/docs/sources/web/browser/tagging',
            ],
            to: '/docs/sources/web/browser/tagging/html-attributes',
          },
          {
            from: [
              '/docs/clients/walkerjs/using-javascript',
              '/docs/clients/walkerjs/versions/2.1.3/using-javascript',
              '/docs/sources/walkerjs/using-javascript',
              '/docs/sources/javascript-elb',
            ],
            to: '/docs/sources/web/browser/tagging/javascript',
          },
          {
            from: '/docs/utils/tagger',
            to: '/docs/sources/web/browser/tagger',
          },
          {
            from: [
              '/docs/sources/dataLayer',
              '/docs/sources/dataLayer/configration',
              '/docs/sources/dataLayer/configuration',
              '/docs/sources/dataLayer/consent_mode',
              '/docs/sources/dataLayer/installation',
              '/docs/sources/dataLayer/testing',
              '/docs/sources/datalayer',
            ],
            to: '/docs/sources/web/dataLayer',
          },
          {
            from: [
              '/docs/clients',
              '/docs/sources/overview',
              '/docs/sources/sources',
              '/docs/getting_started/sources',
            ],
            to: '/docs/sources',
          },
          {
            from: [
              '/docs/clients/node',
              '/docs/clients/node/commands',
              '/docs/clients/node/installation',
              '/docs/sources/node',
              '/docs/sources/node/commands',
              '/docs/sources/node/configuration',
              '/docs/sources/node/installation',
              '/docs/sources/node/versions',
              '/docs/stacks',
              '/docs/stacks/custom',
              '/docs/stacks/gtm',
              '/docs/stacks/gtm/tag_template',
            ],
            to: '/docs/sources/server',
          },
          {
            from: '/docs/stacks/firebase',
            to: '/docs/sources/server/gcp',
          },
          {
            from: [
              '/docs/collector/configuration',
              '/docs/collectors',
              '/docs/collectors/node-collector',
              '/docs/collectors/server',
              '/docs/collectors/server-collector',
              '/docs/collectors/server-collector/configuration',
              '/docs/collectors/server-collector/installation',
              '/docs/collectors/server/configuration',
              '/docs/collectors/server/installation',
              '/docs/collectors/web',
              '/docs/collectors/web-collector',
              '/docs/collectors/web-collector/configuration',
              '/docs/collectors/web-collector/installation/gtm',
              '/docs/collectors/web/configuration',
              '/docs/collectors/web/installation',
              '/docs/collectors/web/installation/gtm',
              '/docs/collectors/web/installation/script',
            ],
            to: '/docs/collector',
          },
          {
            from: [
              '/docs/collectors/server/commands',
              '/docs/collectors/web/commands',
              '/docs/consent_management/commands',
              '/docs/clients/walkerjs/hooks',
              '/docs/utils/hooks',
            ],
            to: '/docs/collector/commands',
          },
          {
            from: [
              '/docs/clients/walkerjs/debugging',
              '/docs/clients/walkerjs/testing',
              '/docs/collector/testing',
              '/docs/collectors/web/testing',
              '/docs/sources/node/testing',
              '/docs/sources/walkerjs/testing',
            ],
            to: '/docs/guides/debugging',
          },
          {
            from: [
              '/docs/clients/walkerjs/user-identification',
              '/docs/guides/user_stitching',
              '/docs/user_stitching',
            ],
            to: '/docs/guides/user-stitching',
          },
          {
            from: '/docs/utils/session',
            to: '/docs/guides/session',
          },
          {
            from: [
              '/docs/consent_management',
              '/docs/consent_management/configuration',
              '/docs/consent_management/overview',
              '/docs/guides/consent_management',
              '/docs/getting-started/quickstart/consent-management',
            ],
            to: '/docs/guides/consent',
          },
          {
            from: [
              '/docs/destinations/configuration',
              '/docs/destinations/overview',
              '/docs/destinations/node',
              '/docs/destinations/web',
              '/docs/getting_started/destinations',
            ],
            to: '/docs/destinations',
          },
          {
            from: [
              '/docs/destinations/custom',
              '/docs/destinations/web/custom',
              '/docs/getting-started/quickstart/custom-destination',
            ],
            to: '/docs/destinations/create-your-own',
          },
          {
            from: '/docs/destinations/web/api',
            to: '/docs/destinations/api/web',
          },
          {
            from: '/docs/destinations/node/api',
            to: '/docs/destinations/api/server',
          },
          {
            from: '/docs/web/google',
            to: '/docs/destinations/web/gtag',
          },
          {
            from: [
              '/docs/destinations/google-ga4',
              '/docs/destinations/web/ga4',
              '/docs/destinations/web/google-ga4',
              '/docs/web/google/ga4',
            ],
            to: '/docs/destinations/web/gtag/ga4',
          },
          {
            from: [
              '/docs/destinations/google-ads',
              '/docs/destinations/web/gads',
              '/docs/destinations/web/google-ads',
              '/docs/destinations/web/google_ads',
              '/docs/web/google/ads',
            ],
            to: '/docs/destinations/web/gtag/ads',
          },
          {
            from: [
              '/docs/destinations/google-gtm',
              '/docs/destinations/web/google-gtm',
              '/docs/destinations/web/gtm',
              '/docs/web/google/gtm',
            ],
            to: '/docs/destinations/web/gtag/gtm',
          },
          {
            from: [
              '/docs/destinations/meta',
              '/docs/destinations/meta-pixel',
              '/docs/destinations/web/meta',
              '/docs/web/meta',
            ],
            to: '/docs/destinations/web/meta-pixel',
          },
          {
            from: [
              '/docs/destinations/piwikpro',
              '/docs/destinations/web/piwik',
              '/docs/web/piwikpro',
            ],
            to: '/docs/destinations/web/piwikpro',
          },
          {
            from: ['/docs/destinations/plausible', '/docs/web/plausible'],
            to: '/docs/destinations/web/plausible',
          },
          {
            from: ['/docs/destinations/aws', '/docs/destinations/node/aws'],
            to: '/docs/destinations/server/aws',
          },
          {
            from: [
              '/docs/destinations/bigquery',
              '/docs/destinations/node/bigquery',
              '/docs/destinations/server/gcp/bigquery',
              '/docs/node/google',
            ],
            to: '/docs/destinations/server/gcp',
          },
          {
            from: [
              '/docs/destinations/node/meta',
              '/docs/destinations/server/meta',
              '/docs/node/meta',
            ],
            to: '/docs/destinations/server/meta-capi',
          },
          {
            from: [
              '/docs/destinations/event-mapping',
              '/docs/destinations/event_mapping',
              '/docs/destinations/mapping',
              '/docs/guides/event-mapping',
              '/docs/utils/mapping',
              '/docs/getting-started/quickstart/custom-mapping-functions',
            ],
            to: '/docs/mapping',
          },
          {
            from: '/docs/transformers/cache',
            to: '/docs/stores/cache',
          },
          {
            from: '/docs/transformers/router',
            to: '/docs/transformers',
          },
          {
            from: [
              '/docs/transformers/validator',
              '/docs/utils/validate',
              '/docs/utils/validation',
            ],
            to: '/docs/transformers/validate',
          },
          {
            from: [
              '/docs/utils',
              '/docs/utils/helper',
              '/docs/utils/installation',
              '/docs/utils/versions',
            ],
            to: '/docs/core',
          },
          {
            from: [
              '/docs/getting-started/quick-start',
              '/docs/getting-started/quickstart/cdn',
              '/docs/getting-started/quickstart/walker-with-sources',
              '/docs/getting_started/quick_start',
            ],
            to: '/docs/getting-started/quickstart',
          },
          {
            from: [
              '/docs/getting_started/event-model',
              '/docs/walkeros/event-model',
            ],
            to: '/docs/getting-started/event-model',
          },
          {
            from: [
              '/docs/getting-started/step-examples',
              '/docs/guides/interactive-examples',
            ],
            to: '/docs/getting-started/flow/step-examples',
          },
          {
            from: '/docs/contract',
            to: '/docs/getting-started/flow/contract',
          },
          {
            from: ['/docs/guides/migrations', '/docs/migrations'],
            to: '/docs/guides/migration',
          },
          {
            from: '/docs/migrations/elbwalker_to_walkeros',
            to: '/docs/migrating/v3-to-v4',
          },
          {
            from: '/docs/comparisons/comparisons',
            to: '/docs/comparisons',
          },
          {
            from: '/docs/comparisons/dataLayerGTM',
            to: '/docs/comparisons/dataLayer',
          },
          {
            from: ['/docs/apps', '/docs/apps/walkerjs', '/docs/guides/gtm'],
            to: '/docs/getting-started/quickstart/walkerjs',
          },
          {
            from: '/docs/getting-started/first-checks',
            to: '/docs/getting-started/quickstart',
          },
          {
            from: ['/docs/apps/runner', '/docs/apps/docker'],
            to: '/docs/apps/runtime',
          },
          {
            from: [
              '/docs/intro',
              '/docs/walkeros',
              '/docs/walkeros/getting-started',
              '/docs/walkeros/privacy',
              '/docs/getting-started/what_is_walkeros',
              '/docs/getting_started/what_is_walkeros',
            ],
            to: '/docs/',
          },
        ],
      },
    ],
    [
      '@signalwire/docusaurus-plugin-llms-txt',
      {
        siteTitle: 'walkerOS Documentation',
        siteDescription: llmsTxtPreamble,
        // Every .md export is a published artifact behind llms.txt, so a failed
        // export fails the build and names the route. The default 'warn'
        // silently drops the page's .md. postBuild does not run in
        // `docusaurus start`, so local writing is unaffected.
        onRouteError: 'throw',
        // depth: 2 groups routes like /docs/destinations/web/amplitude into the
        // "docs/destinations" category, mirroring the pipeline taxonomy.
        depth: 2,
        enableDescriptions: true,
        // Order the llms.txt sections along the pipeline taxonomy.
        includeOrder: [
          '/docs/getting-started/**',
          '/docs/recipes/**',
          '/docs/sources/**',
          '/docs/collector/**',
          '/docs/destinations/**',
          '/docs/transformers/**',
          '/docs/stores/**',
          '/docs/mapping/**',
          '/docs/apps/**',
          '/docs/guides/**',
        ],
        content: {
          enableMarkdownFiles: true,
          // No llms-full.txt: a multi-megabyte concatenation exceeds any
          // practical context budget, and compact context beats full docs.
          // Agents follow llms.txt links to the per-page .md exports instead.
          enableLlmsFullTxt: false,
          // llms.txt is read detached from the site: pasted into an agent's
          // context, chunked, or fetched on its own. A root-relative target has
          // nothing to resolve against there, so the production export is fully
          // qualified with the site url. Preview builds stay relative on
          // purpose: the plugin appends the baseUrl to the site url while
          // route paths already carry it, which doubles the prefix on any
          // non-root baseUrl.
          relativePaths: Boolean(process.env.DOCUSAURUS_BASEURL),
          excludeRoutes: ['/search', '/404', '/tags/**'],
          // These run on the page hast before the Markdown conversion:
          // - React's server render leaves `<!-- -->` between adjacent text
          //   nodes; drop every comment so none reaches the Markdown.
          // - Caption the flow-complete snippets and check their code blocks
          //   name a language; write each recipe figure's Markdown twin from
          //   the recipe files.
          beforeDefaultRehypePlugins: [
            exportDropComments,
            [exportFlowSnippets, { root: repositoryRoot }],
          ],
          // These run on the mdast of the per-page exports only, so neither
          // touches llms.txt:
          // - The export appends `.md` to the route path, so a trailing-slash
          //   route yields `/docs/mapping/.md` while the page is written to
          //   `/docs/mapping.md`. Rewrite those targets after the export's own
          //   link handling.
          // - An export is read detached from the site, often by an agent that
          //   landed on one narrow page. Give it a pointer to the index.
          remarkPlugins: [
            normalizeExportLinks,
            [prependExportContext, { indexUrl: `${vars.site}/llms.txt` }],
          ],
        },
      } satisfies LlmsTxtOptions,
    ],
  ],
};

async function tailwindPlugin() {
  return {
    name: 'docusaurus-tailwindcss-plugin',
    configurePostCss(postcssOptions) {
      postcssOptions.plugins = [
        ...postcssOptions.plugins,
        require('@tailwindcss/postcss'),
      ];
      return postcssOptions;
    },
    configureWebpack(config) {
      return {
        module: {
          rules: [
            {
              test: /\.scss$/,
              use: ['style-loader', 'css-loader', 'sass-loader'],
            },
          ],
        },
      };
    },
  };
}

// Filter Monaco's cancelation rejection out of the webpack-dev-server
// overlay. The browser-side listener in @walkeros/explorer silences the
// raw rejection, but the overlay hooks rejections independently.
//
// webpack-dev-server stringifies this function with `.toString()` and
// eval's it in the browser, so it must be self-contained with no
// closed-over references. Logic mirrors `isMonacoCancellation` in
// @walkeros/explorer — keep the two in sync.
async function devOverlayFilterPlugin(): Promise<Plugin<unknown>> {
  return {
    name: 'walkeros-dev-overlay-filter',
    configureWebpack: () =>
      ({
        devServer: {
          client: {
            overlay: {
              runtimeErrors: (error: unknown) => {
                const seen = new Set<unknown>();
                const check = (v: unknown): boolean => {
                  if (!v || typeof v !== 'object' || seen.has(v)) return false;
                  seen.add(v);
                  const o = v as { type?: string; cause?: unknown };
                  if (o.type === 'cancelation') return true;
                  return check(o.cause);
                };
                return !check(error);
              },
            },
          },
        },
      }) as never,
  };
}

export default config;
