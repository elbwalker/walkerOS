/** Any JSON value a flow file holds. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | JsonObject;
export interface JsonObject {
  [key: string]: JsonValue;
}

export type FlowPlatform = 'web' | 'server';

interface PackageOption {
  readonly platform: FlowPlatform;
  readonly label: string;
  /** The step's name in the flow. */
  readonly step: string;
  readonly package: string;
  /** The export, for a package with several. */
  readonly import?: string;
  readonly settings?: JsonObject;
}

export interface SourceOption extends PackageOption {
  readonly kind: 'source';
  readonly group: string;
  readonly primary?: true;
}

export interface TransformerOption extends PackageOption {
  readonly kind: 'transformer';
}

export interface DestinationOption extends PackageOption {
  readonly kind: 'destination';
  readonly group: string;
  /** The consent key its events need; none for a tool the operator runs. */
  readonly consent?: 'analytics' | 'marketing';
  /** The vendor's own name for a purchase, where it has one. */
  readonly event?: string;
  /** Step config beside settings, consent and mapping. */
  readonly config?: JsonObject;
}

export type FlowOption = SourceOption | TransformerOption | DestinationOption;

/** Consent tools: a page has one, so picking one drops the other. */
export const CONSENT_GROUP = 'Consent (CMP)';

/**
 * The packages the flow builder offers, with the settings each one requires and
 * the vendor script switched on where the destination leaves it to the page.
 * GTM stays off: its container is usually on the page already. A test runs
 * every one through walkerOS's own validator.
 */
export const FLOW_OPTIONS: readonly FlowOption[] = [
  {
    kind: 'source',
    platform: 'web',
    group: 'Sources',
    label: 'Browser source',
    step: 'browser',
    package: '@walkeros/web-source-browser',
    primary: true,
    settings: { pageview: true },
  },
  {
    kind: 'source',
    platform: 'web',
    group: 'Sources',
    label: 'dataLayer',
    step: 'datalayer',
    package: '@walkeros/web-source-datalayer',
  },
  {
    kind: 'source',
    platform: 'web',
    group: 'Sources',
    label: 'Session',
    step: 'session',
    package: '@walkeros/web-source-session',
  },
  {
    kind: 'source',
    platform: 'web',
    group: 'Consent (CMP)',
    label: 'Cookiebot',
    step: 'cookiebot',
    package: '@walkeros/web-source-cmp-cookiebot',
  },
  {
    kind: 'source',
    platform: 'web',
    group: 'Consent (CMP)',
    label: 'CookieConsent',
    step: 'cookieconsent',
    package: '@walkeros/web-source-cmp-cookieconsent',
  },
  {
    kind: 'source',
    platform: 'web',
    group: 'Consent (CMP)',
    label: 'CookieFirst',
    step: 'cookiefirst',
    package: '@walkeros/web-source-cmp-cookiefirst',
  },
  {
    kind: 'source',
    platform: 'web',
    group: 'Consent (CMP)',
    label: 'CookiePro',
    step: 'cookiepro',
    package: '@walkeros/web-source-cmp-cookiepro',
  },
  {
    kind: 'source',
    platform: 'web',
    group: 'Consent (CMP)',
    label: 'Usercentrics',
    step: 'usercentrics',
    package: '@walkeros/web-source-cmp-usercentrics',
  },
  {
    kind: 'source',
    platform: 'server',
    group: 'HTTP',
    label: 'Express',
    step: 'express',
    package: '@walkeros/server-source-express',
    primary: true,
    settings: { paths: [{ path: '/collect', methods: ['POST'] }] },
  },
  {
    kind: 'source',
    platform: 'server',
    group: 'HTTP',
    label: 'Fetch (edge)',
    step: 'fetchedge',
    package: '@walkeros/server-source-fetch',
  },
  {
    kind: 'source',
    platform: 'server',
    group: 'Cloud',
    label: 'AWS Lambda',
    step: 'awslambda',
    package: '@walkeros/server-source-aws',
    import: 'sourceLambda',
  },
  {
    kind: 'source',
    platform: 'server',
    group: 'Cloud',
    label: 'AWS SQS',
    step: 'awssqs',
    package: '@walkeros/server-source-aws',
    import: 'sourceSqs',
    settings: { queueName: '$env.SQS_QUEUE' },
  },
  {
    kind: 'source',
    platform: 'server',
    group: 'Cloud',
    label: 'GCP Functions',
    step: 'gcpfunctions',
    package: '@walkeros/server-source-gcp',
    import: 'sourceCloudFunction',
  },
  {
    kind: 'source',
    platform: 'server',
    group: 'Cloud',
    label: 'GCP Pub/Sub',
    step: 'gcppubsub',
    package: '@walkeros/server-source-gcp',
    import: 'sourcePubSubPull',
    settings: {
      projectId: '$env.GCP_PROJECT',
      subscription: '$env.PUBSUB_SUBSCRIPTION',
    },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Analytics',
    label: 'GA4',
    step: 'ga4',
    package: '@walkeros/web-destination-gtag',
    consent: 'analytics',
    event: 'purchase',
    config: { loadScript: true },
    settings: { ga4: { measurementId: '$env.GA4_MEASUREMENT_ID' } },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Analytics',
    label: 'Amplitude',
    step: 'amplitude',
    package: '@walkeros/web-destination-amplitude',
    consent: 'analytics',
    settings: { apiKey: '$env.AMPLITUDE_API_KEY' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Analytics',
    label: 'Mixpanel',
    step: 'mixpanel',
    package: '@walkeros/web-destination-mixpanel',
    consent: 'analytics',
    settings: { apiKey: '$env.MIXPANEL_TOKEN' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Analytics',
    label: 'PostHog',
    step: 'posthog',
    package: '@walkeros/web-destination-posthog',
    consent: 'analytics',
    settings: { apiKey: '$env.POSTHOG_KEY' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Analytics',
    label: 'Piwik PRO',
    step: 'piwikpro',
    package: '@walkeros/web-destination-piwikpro',
    consent: 'analytics',
    config: { loadScript: true },
    settings: { url: '$env.PIWIK_URL', appId: '$env.PIWIK_APP_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Analytics',
    label: 'Matomo',
    step: 'matomo',
    package: '@walkeros/web-destination-matomo',
    consent: 'analytics',
    config: { loadScript: true },
    settings: { url: '$env.MATOMO_URL', siteId: '$env.MATOMO_SITE_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Analytics',
    label: 'Plausible',
    step: 'plausible',
    package: '@walkeros/web-destination-plausible',
    consent: 'analytics',
    config: { loadScript: true },
    settings: { domain: '$env.PLAUSIBLE_DOMAIN' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Analytics',
    label: 'Heap',
    step: 'heap',
    package: '@walkeros/web-destination-heap',
    consent: 'analytics',
    config: { loadScript: true },
    settings: { appId: '$env.HEAP_APP_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Analytics',
    label: 'Piano',
    step: 'piano',
    package: '@walkeros/web-destination-piano',
    consent: 'analytics',
    config: { loadScript: true },
    settings: {
      site: '$env.PIANO_SITE',
      collectDomain: '$env.PIANO_COLLECT_DOMAIN',
    },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Analytics',
    label: 'Snowplow',
    step: 'snowplow',
    package: '@walkeros/web-destination-snowplow',
    consent: 'analytics',
    config: { loadScript: true },
    settings: { collectorUrl: '$env.SNOWPLOW_COLLECTOR' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Analytics',
    label: 'Segment',
    step: 'segment',
    package: '@walkeros/web-destination-segment',
    consent: 'analytics',
    event: 'Order Completed',
    settings: { apiKey: '$env.SEGMENT_WRITE_KEY' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Ads',
    label: 'Floodlight',
    step: 'floodlight',
    package: '@walkeros/web-destination-gtag',
    consent: 'marketing',
    config: { loadScript: true },
    settings: { floodlight: { advertiserId: '$env.FLOODLIGHT_ID' } },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Ads',
    label: 'Google Ads',
    step: 'googleads',
    package: '@walkeros/web-destination-gtag',
    consent: 'marketing',
    config: { loadScript: true },
    settings: { ads: { conversionId: '$env.GOOGLE_ADS_ID' } },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Ads',
    label: 'GTM',
    step: 'gtm',
    package: '@walkeros/web-destination-gtag',
    settings: { gtm: { containerId: '$env.GTM_ID' } },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Ads',
    label: 'Meta Pixel',
    step: 'metapixel',
    package: '@walkeros/web-destination-meta',
    consent: 'marketing',
    event: 'Purchase',
    config: { loadScript: true },
    settings: { pixelId: '$env.META_PIXEL_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Ads',
    label: 'TikTok',
    step: 'tiktok',
    package: '@walkeros/web-destination-tiktok',
    consent: 'marketing',
    settings: { apiKey: '$env.TIKTOK_PIXEL_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Ads',
    label: 'Pinterest',
    step: 'pinterest',
    package: '@walkeros/web-destination-pinterest',
    consent: 'marketing',
    event: 'checkout',
    settings: { apiKey: '$env.PINTEREST_TAG_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Ads',
    label: 'LinkedIn',
    step: 'linkedin',
    package: '@walkeros/web-destination-linkedin',
    consent: 'marketing',
    config: { loadScript: true },
    settings: { apiKey: '$env.LINKEDIN_PARTNER_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Ads',
    label: 'Microsoft Ads',
    step: 'microsoftads',
    package: '@walkeros/web-destination-bing',
    consent: 'marketing',
    event: 'purchase',
    config: { loadScript: true },
    settings: { tagId: '$env.BING_TAG_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Ads',
    label: 'OpenAI Ads',
    step: 'openaiads',
    package: '@walkeros/web-destination-openai-ads',
    consent: 'marketing',
    config: { loadScript: true },
    settings: { pixelId: '$env.OPENAI_PIXEL_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Ads',
    label: 'X (Twitter)',
    step: 'x',
    package: '@walkeros/web-destination-twitter',
    consent: 'marketing',
    // Sends only the events a rule maps.
    config: {
      loadScript: true,
      mapping: {
        order: {
          complete: {
            settings: {
              eventId: { value: '$env.X_EVENT_ID' },
              value: 'data.value',
              currency: 'data.currency',
            },
            data: { map: { conversion_id: 'data.id' } },
          },
        },
      },
    },
    settings: { pixelId: '$env.X_PIXEL_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Ads',
    label: 'Reddit',
    step: 'reddit',
    package: '@walkeros/web-destination-reddit',
    consent: 'marketing',
    config: {
      loadScript: true,
      mapping: {
        page: { view: { name: 'PageVisit' } },
        order: {
          complete: {
            name: 'Purchase',
            data: {
              map: {
                event_metadata: {
                  map: {
                    conversion_id: 'data.id',
                    value_decimal: 'data.value',
                    currency: 'data.currency',
                  },
                },
              },
            },
          },
        },
      },
    },
    settings: { pixelId: '$env.REDDIT_PIXEL_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Experience',
    label: 'Clarity',
    step: 'clarity',
    package: '@walkeros/web-destination-clarity',
    consent: 'analytics',
    settings: { apiKey: '$env.CLARITY_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Experience',
    label: 'Hotjar',
    step: 'hotjar',
    package: '@walkeros/web-destination-hotjar',
    consent: 'analytics',
    settings: { siteId: '$env.HOTJAR_SITE_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Experience',
    label: 'FullStory',
    step: 'fullstory',
    package: '@walkeros/web-destination-fullstory',
    consent: 'analytics',
    settings: { orgId: '$env.FULLSTORY_ORG_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Experience',
    label: 'Optimizely',
    step: 'optimizely',
    package: '@walkeros/web-destination-optimizely',
    consent: 'analytics',
    settings: { sdkKey: '$env.OPTIMIZELY_SDK_KEY', userId: 'user.device' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'CRM & email',
    label: 'HubSpot',
    step: 'hubspot',
    package: '@walkeros/web-destination-hubspot',
    consent: 'marketing',
    config: { loadScript: true },
    settings: { hubId: '$env.HUBSPOT_HUB_ID' },
  },
  {
    kind: 'destination',
    platform: 'web',
    group: 'Your server',
    label: 'Your server',
    step: 'yourserver',
    package: '@walkeros/web-destination-api',
    settings: { url: '$env.SERVER_URL' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Analytics',
    label: 'GA4',
    step: 'ga4',
    package: '@walkeros/server-destination-ga4',
    consent: 'analytics',
    event: 'purchase',
    settings: {
      measurementId: '$env.GA4_MEASUREMENT_ID',
      apiSecret: '$secret.GA4_API_SECRET',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Analytics',
    label: 'Amplitude',
    step: 'amplitude',
    package: '@walkeros/server-destination-amplitude',
    consent: 'analytics',
    settings: { apiKey: '$secret.AMPLITUDE_API_KEY' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Analytics',
    label: 'Mixpanel',
    step: 'mixpanel',
    package: '@walkeros/server-destination-mixpanel',
    consent: 'analytics',
    settings: { apiKey: '$secret.MIXPANEL_TOKEN' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Analytics',
    label: 'PostHog',
    step: 'posthog',
    package: '@walkeros/server-destination-posthog',
    consent: 'analytics',
    settings: { apiKey: '$secret.POSTHOG_KEY' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Analytics',
    label: 'Piwik PRO',
    step: 'piwikpro',
    package: '@walkeros/server-destination-piwikpro',
    consent: 'analytics',
    settings: { url: '$env.PIWIK_URL', appId: '$env.PIWIK_APP_ID' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Analytics',
    label: 'Matomo',
    step: 'matomo',
    package: '@walkeros/server-destination-matomo',
    consent: 'analytics',
    settings: { url: '$env.MATOMO_URL', siteId: '$env.MATOMO_SITE_ID' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Analytics',
    label: 'Segment',
    step: 'segment',
    package: '@walkeros/server-destination-segment',
    consent: 'analytics',
    event: 'Order Completed',
    settings: { writeKey: '$secret.SEGMENT_WRITE_KEY' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Analytics',
    label: 'RudderStack',
    step: 'rudderstack',
    package: '@walkeros/server-destination-rudderstack',
    consent: 'analytics',
    event: 'Order Completed',
    settings: {
      writeKey: '$secret.RUDDERSTACK_WRITE_KEY',
      dataPlaneUrl: '$env.RUDDERSTACK_URL',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Analytics',
    label: 'mParticle',
    step: 'mparticle',
    package: '@walkeros/server-destination-mparticle',
    consent: 'analytics',
    settings: {
      apiKey: '$secret.MPARTICLE_KEY',
      apiSecret: '$secret.MPARTICLE_SECRET',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Ads',
    label: 'Meta CAPI',
    step: 'metacapi',
    package: '@walkeros/server-destination-meta',
    consent: 'marketing',
    event: 'Purchase',
    settings: {
      pixelId: '$env.META_PIXEL_ID',
      accessToken: '$secret.META_ACCESS_TOKEN',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Ads',
    label: 'Google Ads',
    step: 'googleads',
    package: '@walkeros/server-destination-datamanager',
    consent: 'marketing',
    config: { credentials: '$secret.GCP_SA' },
    settings: {
      destinations: [
        {
          operatingAccount: {
            accountId: '$env.GADS_ACCOUNT_ID',
            accountType: 'GOOGLE_ADS',
          },
          productDestinationId: '$env.GADS_CONVERSION_ACTION',
        },
      ],
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Ads',
    label: 'TikTok',
    step: 'tiktok',
    package: '@walkeros/server-destination-tiktok',
    consent: 'marketing',
    settings: {
      pixelCode: '$env.TIKTOK_PIXEL_CODE',
      accessToken: '$secret.TIKTOK_ACCESS_TOKEN',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Ads',
    label: 'Pinterest',
    step: 'pinterest',
    package: '@walkeros/server-destination-pinterest',
    consent: 'marketing',
    event: 'checkout',
    settings: {
      accessToken: '$secret.PINTEREST_TOKEN',
      adAccountId: '$env.PINTEREST_AD_ACCOUNT',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Ads',
    label: 'LinkedIn',
    step: 'linkedin',
    package: '@walkeros/server-destination-linkedin',
    consent: 'marketing',
    // Sends only the events a rule maps.
    config: { mapping: { order: { complete: {} } } },
    settings: {
      accessToken: '$secret.LINKEDIN_TOKEN',
      conversionRuleId: '$env.LINKEDIN_CONVERSION_RULE',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Ads',
    label: 'Snapchat',
    step: 'snapchat',
    package: '@walkeros/server-destination-snapchat',
    consent: 'marketing',
    event: 'PURCHASE',
    settings: {
      accessToken: '$secret.SNAP_TOKEN',
      pixelId: '$env.SNAP_PIXEL_ID',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Ads',
    label: 'Reddit',
    step: 'reddit',
    package: '@walkeros/server-destination-reddit',
    consent: 'marketing',
    config: {
      mapping: {
        page: { view: { name: 'PageVisit' } },
        order: {
          complete: {
            name: 'Purchase',
            data: {
              map: {
                event_metadata: {
                  map: {
                    conversion_id: 'data.id',
                    value_decimal: 'data.value',
                    currency: 'data.currency',
                  },
                },
              },
            },
          },
        },
      },
    },
    settings: {
      accessToken: '$secret.REDDIT_TOKEN',
      pixelId: '$env.REDDIT_PIXEL_ID',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Ads',
    label: 'Microsoft Ads',
    step: 'microsoftads',
    package: '@walkeros/server-destination-bing',
    consent: 'marketing',
    settings: { accessToken: '$secret.BING_TOKEN', tagId: '$env.BING_TAG_ID' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Ads',
    label: 'Criteo',
    step: 'criteo',
    package: '@walkeros/server-destination-criteo',
    consent: 'marketing',
    settings: {
      partnerId: '$env.CRITEO_PARTNER_ID',
      callerId: '$env.CRITEO_CALLER_ID',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Ads',
    label: 'X (Twitter)',
    step: 'x',
    package: '@walkeros/server-destination-twitter',
    consent: 'marketing',
    // Sends only the events a rule maps.
    config: {
      mapping: {
        order: {
          complete: {
            settings: { value: 'data.value', currency: 'data.currency' },
            data: { map: { conversion_id: 'data.id' } },
          },
        },
      },
    },
    settings: {
      pixelId: '$env.X_PIXEL_ID',
      eventId: '$env.X_EVENT_ID',
      consumerKey: '$secret.X_CONSUMER_KEY',
      consumerSecret: '$secret.X_CONSUMER_SECRET',
      accessToken: '$secret.X_ACCESS_TOKEN',
      accessTokenSecret: '$secret.X_ACCESS_SECRET',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Ads',
    label: 'OpenAI Ads',
    step: 'openaiads',
    package: '@walkeros/server-destination-openai-ads',
    consent: 'marketing',
    settings: {
      apiKey: '$secret.OPENAI_ADS_KEY',
      pixelId: '$env.OPENAI_PIXEL_ID',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'CRM & email',
    label: 'HubSpot',
    step: 'hubspot',
    package: '@walkeros/server-destination-hubspot',
    consent: 'marketing',
    settings: {
      accessToken: '$secret.HUBSPOT_TOKEN',
      eventNamePrefix: '$env.HUBSPOT_EVENT_PREFIX',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'CRM & email',
    label: 'Klaviyo',
    step: 'klaviyo',
    package: '@walkeros/server-destination-klaviyo',
    consent: 'marketing',
    settings: { apiKey: '$secret.KLAVIYO_KEY' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'CRM & email',
    label: 'Customer.io',
    step: 'customerio',
    package: '@walkeros/server-destination-customerio',
    consent: 'marketing',
    settings: { siteId: '$env.CIO_SITE_ID', apiKey: '$secret.CIO_API_KEY' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Warehouse & streams',
    label: 'BigQuery',
    step: 'bigquery',
    package: '@walkeros/server-destination-gcp',
    import: 'destinationBigQuery',
    config: { credentials: '$secret.GCP_SA' },
    settings: {
      projectId: '$env.GCP_PROJECT',
      datasetId: 'walkeros',
      tableId: 'events',
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Warehouse & streams',
    label: 'GCP Pub/Sub',
    step: 'gcppubsub',
    package: '@walkeros/server-destination-gcp',
    import: 'destinationPubSub',
    config: { credentials: '$secret.GCP_SA' },
    settings: { projectId: '$env.GCP_PROJECT', topic: '$env.PUBSUB_TOPIC' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Warehouse & streams',
    label: 'AWS Firehose',
    step: 'awsfirehose',
    package: '@walkeros/server-destination-aws',
    import: 'destinationFirehose',
    settings: { streamName: '$env.FIREHOSE_STREAM' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Warehouse & streams',
    label: 'AWS SNS',
    step: 'awssns',
    package: '@walkeros/server-destination-aws',
    import: 'destinationSNS',
    settings: { topicArn: '$env.SNS_TOPIC_ARN' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Warehouse & streams',
    label: 'ClickHouse',
    step: 'clickhouse',
    package: '@walkeros/server-destination-clickhouse',
    settings: { url: '$env.CLICKHOUSE_URL' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Warehouse & streams',
    label: 'Kafka',
    step: 'kafka',
    package: '@walkeros/server-destination-kafka',
    settings: {
      kafka: { brokers: ['$env.KAFKA_BROKER'], topic: 'walkeros-events' },
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Warehouse & streams',
    label: 'Redis',
    step: 'redis',
    package: '@walkeros/server-destination-redis',
    settings: {
      redis: { streamKey: 'walkeros:events', url: '$env.REDIS_URL' },
    },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Warehouse & streams',
    label: 'SQLite',
    step: 'sqlite',
    package: '@walkeros/server-destination-sqlite',
    settings: { sqlite: { url: './events.db' } },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Other',
    label: 'File',
    step: 'file',
    package: '@walkeros/server-destination-file',
    settings: { filename: 'events.jsonl' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Other',
    label: 'API',
    step: 'api',
    package: '@walkeros/server-destination-api',
    settings: { url: '$env.API_URL' },
  },
  {
    kind: 'destination',
    platform: 'server',
    group: 'Other',
    label: 'Slack',
    step: 'slack',
    package: '@walkeros/server-destination-slack',
    settings: { webhookUrl: '$secret.SLACK_WEBHOOK' },
  },
  {
    kind: 'transformer',
    platform: 'server',
    label: 'Bot detection',
    step: 'botdetection',
    package: '@walkeros/server-transformer-bot',
  },
  {
    kind: 'transformer',
    platform: 'server',
    label: 'Cookieless ID',
    step: 'cookielessid',
    package: '@walkeros/server-transformer-fingerprint',
    settings: { salt: '$secret.FINGERPRINT_SALT' },
  },
];

export interface FlowSelection {
  readonly platform: FlowPlatform;
  /** The `optionKey` of every picked option, of both platforms. */
  readonly picked: readonly string[];
  readonly consent: boolean;
  readonly mapping: boolean;
}

export function optionKey(option: FlowOption): string {
  return `${option.platform}.${option.kind}.${option.step}`;
}

/** What the builder shows first, on the server too. */
export const FLOW_START: FlowSelection = {
  platform: 'web',
  picked: [
    'web.source.browser',
    'web.source.usercentrics',
    'web.destination.ga4',
    'web.destination.metapixel',
    'server.source.express',
    'server.transformer.botdetection',
    'server.destination.ga4',
    'server.destination.metacapi',
    'server.destination.bigquery',
  ],
  consent: true,
  mapping: true,
};

function isConsentTool(option: FlowOption): boolean {
  return option.kind === 'source' && option.group === CONSENT_GROUP;
}

/** The selection with `option` picked, or dropped when it was. */
export function toggleOption(
  selection: FlowSelection,
  option: FlowOption,
): FlowSelection {
  const key = optionKey(option);
  if (selection.picked.includes(key))
    return {
      ...selection,
      picked: selection.picked.filter((picked) => picked !== key),
    };
  const replaced = isConsentTool(option)
    ? FLOW_OPTIONS.filter(isConsentTool).map(optionKey)
    : [];
  return {
    ...selection,
    picked: [
      ...selection.picked.filter((picked) => !replaced.includes(picked)),
      key,
    ],
  };
}

export interface PickedSteps {
  readonly sources: readonly SourceOption[];
  readonly transformers: readonly TransformerOption[];
  readonly destinations: readonly DestinationOption[];
}

/** The picked options of the selected platform by kind, in the builder's order. */
export function pickedSteps({ platform, picked }: FlowSelection): PickedSteps {
  const sources: SourceOption[] = [];
  const transformers: TransformerOption[] = [];
  const destinations: DestinationOption[] = [];
  for (const option of FLOW_OPTIONS) {
    if (option.platform !== platform || !picked.includes(optionKey(option)))
      continue;
    if (option.kind === 'source') sources.push(option);
    else if (option.kind === 'transformer') transformers.push(option);
    else destinations.push(option);
  }
  return { sources, transformers, destinations };
}

function step(option: SourceOption | TransformerOption): JsonObject {
  return {
    package: option.package,
    ...(option.import && { import: option.import }),
    ...(option.kind === 'source' && option.primary && { primary: true }),
    ...(option.settings && { config: { settings: option.settings } }),
  };
}

function destination(
  option: DestinationOption,
  { consent, mapping }: FlowSelection,
): JsonObject {
  const config: JsonObject = {
    ...(consent && option.consent && { consent: { [option.consent]: true } }),
    ...option.config,
    ...(option.settings && { settings: option.settings }),
    ...(mapping &&
      option.event && {
        mapping: { order: { complete: { name: option.event } } },
      }),
  };
  return {
    package: option.package,
    ...(option.import && { import: option.import }),
    ...(Object.keys(config).length > 0 && { config }),
  };
}

/** The flow file for a selection: sources, then a transformer chain, then destinations. */
export function buildFlow(selection: FlowSelection): JsonObject {
  const { sources, transformers, destinations } = pickedSteps(selection);
  const flow: JsonObject = { config: { platform: selection.platform } };
  if (sources.length > 0)
    flow.sources = Object.fromEntries(
      sources.map((option) => [
        option.step,
        {
          ...step(option),
          ...(transformers[0] && { next: transformers[0].step }),
        },
      ]),
    );
  if (transformers.length > 0)
    flow.transformers = Object.fromEntries(
      transformers.map((option, index) => {
        const next = transformers[index + 1];
        return [
          option.step,
          { ...step(option), ...(next && { next: next.step }) },
        ];
      }),
    );
  if (destinations.length > 0)
    flow.destinations = Object.fromEntries(
      destinations.map((option) => [
        option.step,
        destination(option, selection),
      ]),
    );
  return {
    $schema: 'https://walkeros.io/schema/flow/v4.json',
    version: 4,
    flows: { [selection.platform]: flow },
  };
}

function names(options: ReadonlyArray<{ readonly label: string }>): string {
  const labels = options.map((option) => option.label);
  const last = labels.pop() ?? '';
  return labels.length > 0 ? `${labels.join(', ')} and ${last}` : last;
}

/** The same selection as a request to an agent. */
export function flowPrompt(selection: FlowSelection): string {
  const { sources, transformers, destinations } = pickedSteps(selection);
  const where =
    selection.platform === 'web' ? 'in the browser' : 'on the server';
  const parts = [`Set up walkerOS ${where}`];
  if (sources.length > 0) parts.push(` with ${names(sources)}`);
  if (destinations.length > 0)
    parts.push(`, sending to ${names(destinations)}`);
  parts.push('.');
  if (transformers.length > 0) parts.push(` Add ${names(transformers)}.`);
  if (selection.consent)
    for (const consent of ['analytics', 'marketing']) {
      const asking = destinations.filter(
        (option) => option.consent === consent,
      );
      if (asking.length > 0)
        parts.push(
          ` ${names(asking)} ${asking.length > 1 ? 'need' : 'needs'} ${consent} consent.`,
        );
    }
  if (selection.mapping && destinations.some((option) => option.event))
    parts.push(" Map order complete to each vendor's purchase event.");
  return parts.join('');
}
