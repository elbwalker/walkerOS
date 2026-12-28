import type { SidebarsConfig } from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
  docsSidebar: [
    // ── Get Started ──────────────────────────────────────────────
    {
      type: 'category',
      label: 'Get Started',
      collapsed: true,
      items: [
        {
          type: 'doc',
          id: 'getting-started/index',
          label: 'What is walkerOS',
        },
        {
          type: 'category',
          label: 'Quick starts',
          link: {
            type: 'doc',
            id: 'getting-started/quickstart/index',
          },
          items: [
            {
              type: 'doc',
              id: 'getting-started/quickstart/walkerjs',
              label: 'Script tag + GTM',
            },
            'getting-started/quickstart/react',
            'getting-started/quickstart/nextjs',
            'getting-started/quickstart/docker',
          ],
        },
        {
          type: 'doc',
          id: 'apps/mcp',
          label: 'With an AI assistant',
        },
        'getting-started/event-model',
        {
          type: 'category',
          label: 'Examples',
          items: [
            'getting-started/ga4-ecommerce',
            'getting-started/examples/bot-detection',
            'getting-started/examples/fingerprint-bigquery',
            'getting-started/examples/mapping-comparison',
          ],
        },
        {
          type: 'category',
          label: 'Operating modes',
          link: {
            type: 'doc',
            id: 'getting-started/modes/index',
          },
          items: [
            'getting-started/modes/integrated',
            'getting-started/modes/bundled',
          ],
        },
        'getting-started/observe',
        'getting-started/inventory',
        'getting-started/deploy',
        {
          type: 'category',
          label: 'Flow',
          link: {
            type: 'doc',
            id: 'getting-started/flow/index',
          },
          items: [
            'getting-started/flow/routing',
            'getting-started/flow/step-examples',
            'getting-started/flow/contract',
            'getting-started/flow/validate',
          ],
        },
      ],
    },

    // ── Recipes ──────────────────────────────────────────────────
    {
      type: 'category',
      label: 'Recipes',
      link: {
        type: 'doc',
        id: 'recipes/index',
      },
      items: [
        'recipes/write-your-tracking-plan-as-a-contract',
        'recipes/send-purchases-with-items-to-ga4',
        'recipes/keep-broken-events-from-vendors',
      ],
    },

    // ── Reference ────────────────────────────────────────────────
    {
      type: 'category',
      label: 'Reference',
      collapsed: true,
      items: [
        {
          type: 'category',
          label: 'Sources',
          link: {
            type: 'doc',
            id: 'sources/index',
          },
          items: [
            {
              type: 'category',
              label: 'Browser',
              link: {
                type: 'doc',
                id: 'sources/web/browser/index',
              },
              items: [
                'sources/web/browser/commands',
                {
                  type: 'category',
                  label: 'Tagging',
                  items: [
                    'sources/web/browser/tagging/html-attributes',
                    'sources/web/browser/tagging/javascript',
                  ],
                },
                'sources/web/browser/tagger',
              ],
            },
            'sources/web/dataLayer/index',
            'sources/web/session/index',
            'sources/web/shopify/index',
            {
              type: 'category',
              label: 'CMPs',
              link: {
                type: 'doc',
                id: 'sources/web/cmps/index',
              },
              items: [
                'sources/web/cmps/cookiebot/index',
                'sources/web/cmps/cookieconsent/index',
                'sources/web/cmps/cookiefirst/index',
                'sources/web/cmps/cookiepro/index',
                'sources/web/cmps/usercentrics/index',
              ],
            },
            {
              type: 'category',
              label: 'Server',
              link: {
                type: 'doc',
                id: 'sources/server/index',
              },
              items: [
                'sources/scope',
                'sources/envelope',
                'sources/server/express',
                'sources/server/fetch',
                'sources/server/aws',
                'sources/server/sqs',
                'sources/server/gcp',
                'sources/server/pubsub',
              ],
            },
            'sources/create-your-own',
          ],
        },
        {
          type: 'category',
          label: 'Collector',
          link: {
            type: 'doc',
            id: 'collector/index',
          },
          items: [
            'collector/commands',
            'collector/cache',
            'collector/logger',
            'collector/state',
          ],
        },
        {
          type: 'category',
          label: 'Transformers & Mapping',
          link: {
            type: 'doc',
            id: 'transformers/index',
          },
          items: [
            {
              type: 'category',
              label: 'Mapping',
              link: {
                type: 'doc',
                id: 'mapping/index',
              },
              items: ['mapping/value', 'mapping/rule'],
            },
            'transformers/bot',
            'transformers/file',
            'transformers/fingerprint',
            'transformers/ga4',
            'transformers/shopify',
            'transformers/validate',
            'transformers/create-your-own',
          ],
        },
        {
          type: 'category',
          label: 'Stores',
          link: {
            type: 'doc',
            id: 'stores/index',
          },
          items: [
            'stores/cache',
            {
              type: 'doc',
              id: 'stores/server/fs',
              className: 'sidebar-badge-server',
            },
            {
              type: 'doc',
              id: 'stores/server/gcs',
              className: 'sidebar-badge-server',
            },
            {
              type: 'doc',
              id: 'stores/server/s3',
              className: 'sidebar-badge-server',
            },
            {
              type: 'doc',
              id: 'stores/server/sheets',
              className: 'sidebar-badge-server',
            },
            {
              type: 'doc',
              id: 'stores/server/api',
              className: 'sidebar-badge-server',
            },
          ],
        },
        {
          type: 'category',
          label: 'Destinations',
          link: {
            type: 'doc',
            id: 'destinations/index',
          },
          items: [
            {
              type: 'category',
              label: 'Analytics Tools',
              collapsed: true,
              items: [
                {
                  type: 'doc',
                  id: 'destinations/web/a7s',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'category',
                  label: 'Amplitude',
                  items: [
                    {
                      type: 'doc',
                      id: 'destinations/web/amplitude',
                      className: 'sidebar-badge-web',
                    },
                    {
                      type: 'doc',
                      id: 'destinations/server/amplitude',
                      className: 'sidebar-badge-server',
                    },
                  ],
                },
                {
                  type: 'doc',
                  id: 'destinations/web/clarity',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/d8a',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/fullstory',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'category',
                  label: 'Google Gtag',
                  link: {
                    type: 'doc',
                    id: 'destinations/web/gtag/index',
                  },
                  items: [
                    {
                      type: 'doc',
                      id: 'destinations/web/gtag/ga4',
                      className: 'sidebar-badge-web',
                    },
                    {
                      type: 'doc',
                      id: 'destinations/web/gtag/gtm',
                      className: 'sidebar-badge-web',
                    },
                  ],
                },
                {
                  type: 'doc',
                  id: 'destinations/web/heap',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/hotjar',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'category',
                  label: 'Matomo',
                  items: [
                    {
                      type: 'doc',
                      id: 'destinations/web/matomo',
                      className: 'sidebar-badge-web',
                    },
                    {
                      type: 'doc',
                      id: 'destinations/server/matomo',
                      className: 'sidebar-badge-server',
                    },
                  ],
                },
                {
                  type: 'category',
                  label: 'Mixpanel',
                  items: [
                    {
                      type: 'doc',
                      id: 'destinations/web/mixpanel',
                      className: 'sidebar-badge-web',
                    },
                    {
                      type: 'doc',
                      id: 'destinations/server/mixpanel',
                      className: 'sidebar-badge-server',
                    },
                  ],
                },
                {
                  type: 'doc',
                  id: 'destinations/server/mparticle',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/optimizely',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/piano',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'category',
                  label: 'Piwik PRO',
                  items: [
                    {
                      type: 'doc',
                      id: 'destinations/web/piwikpro',
                      className: 'sidebar-badge-web',
                    },
                    {
                      type: 'doc',
                      id: 'destinations/server/piwikpro',
                      className: 'sidebar-badge-server',
                    },
                  ],
                },
                {
                  type: 'doc',
                  id: 'destinations/web/plausible',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'category',
                  label: 'PostHog',
                  items: [
                    {
                      type: 'doc',
                      id: 'destinations/web/posthog',
                      className: 'sidebar-badge-web',
                    },
                    {
                      type: 'doc',
                      id: 'destinations/server/posthog',
                      className: 'sidebar-badge-server',
                    },
                  ],
                },
                {
                  type: 'doc',
                  id: 'destinations/web/publytics',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/rudderstack',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'category',
                  label: 'Segment',
                  items: [
                    {
                      type: 'doc',
                      id: 'destinations/web/segment',
                      className: 'sidebar-badge-web',
                    },
                    {
                      type: 'doc',
                      id: 'destinations/server/segment',
                      className: 'sidebar-badge-server',
                    },
                  ],
                },
                {
                  type: 'doc',
                  id: 'destinations/web/snowplow',
                  className: 'sidebar-badge-web',
                },
              ],
            },
            {
              type: 'category',
              label: 'Marketing Tools',
              collapsed: true,
              items: [
                {
                  type: 'doc',
                  id: 'destinations/web/gtag/floodlight',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/gtag/ads',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/bing',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/bing',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/criteo',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/customerio',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/datamanager',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/ga4',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/gravity',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/hubspot',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/hubspot',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/klaviyo',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/linkedin',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/linkedin',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/meta-pixel',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/meta-capi',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/pinterest',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/openai-ads',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/openai-ads',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/pinterest',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/reddit',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/reddit',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/reditus',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/slack',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/snapchat',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/tiktok',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/tiktok',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/web/twitter',
                  className: 'sidebar-badge-web',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/twitter',
                  className: 'sidebar-badge-server',
                },
              ],
            },
            {
              type: 'category',
              label: 'Data Warehouses',
              collapsed: true,
              items: [
                {
                  type: 'category',
                  label: 'API',
                  link: {
                    type: 'doc',
                    id: 'destinations/api/index',
                  },
                  items: [
                    {
                      type: 'doc',
                      id: 'destinations/api/web',
                      className: 'sidebar-badge-web',
                    },
                    {
                      type: 'doc',
                      id: 'destinations/api/server',
                      className: 'sidebar-badge-server',
                    },
                  ],
                },
                {
                  type: 'doc',
                  id: 'destinations/server/aws',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/sns',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/clickhouse',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/file',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/gcp',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/pubsub',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/kafka',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/redis',
                  className: 'sidebar-badge-server',
                },
                {
                  type: 'doc',
                  id: 'destinations/server/sqlite',
                  className: 'sidebar-badge-server',
                },
              ],
            },
            'destinations/code',
            'destinations/create-your-own',
          ],
        },
        {
          type: 'category',
          label: 'Packages',
          items: [
            'apps/cli',
            'apps/runtime',
            'apps/remote',
            {
              type: 'category',
              label: 'Core',
              link: {
                type: 'doc',
                id: 'core/index',
              },
              items: ['core/web', 'core/server'],
            },
            'apps/telemetry',
            'apps/storybook',
          ],
        },
      ],
    },

    // ── Guides ───────────────────────────────────────────────────
    {
      type: 'category',
      label: 'Guides',
      link: {
        type: 'doc',
        id: 'guides/index',
      },
      items: [
        'guides/debugging',
        'guides/consent/index',
        'guides/shopify',
        'guides/session',
        'guides/user-stitching',
        'guides/reference-syntax',
        'guides/migration',
        'guides/deploy-gcp-cloudrun',
        'guides/deploy-bunny-magic-containers',
      ],
    },

    // ── Migrating ────────────────────────────────────────────────
    {
      type: 'category',
      label: 'Migrating',
      collapsed: true,
      items: [
        'migrating/v3-to-v4',
        'migrate/cli-4x',
        'migrate/server-source-contract',
      ],
    },

    // ── vs. Alternatives ─────────────────────────────────────────
    {
      type: 'category',
      label: 'vs. Alternatives',
      link: {
        type: 'doc',
        id: 'comparisons/index',
      },
      items: [
        'comparisons/dataLayer',
        'comparisons/gtm',
        'comparisons/jentis',
        'comparisons/jitsu',
        'comparisons/rudderstack',
        'comparisons/segment',
        'comparisons/snowplow',
        'comparisons/stape',
      ],
    },

    'upgrading',
    'contributing',
  ],
};

export default sidebars;
