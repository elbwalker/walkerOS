/**
 * @jest-environment node
 */
import { VendorSchemas } from '..';

const { VendorFactsSchema, vendorFactsJsonSchema } = VendorSchemas;

const docs = 'https://publytics.net/documentation';

const publytics = {
  facts: [
    {
      id: 'tracking-script',
      claim:
        'The tracking script is https://api.publytics.net/js/script.manual.min.js, unversioned, and takes the site ID in its data-domain attribute.',
      source: {
        url: `${docs}/register-and-tag-a-website`,
        read: '2026-12-10',
        quote:
          '<script defer data-domain="example.com/EXMPL1" src="https://api.publytics.net/js/script.manual.min.js"></script>',
      },
      recheck: '2027-06-10',
    },
    {
      id: 'pageview-event',
      claim:
        'Events go through the publytics queue function, and a page view is the event named pageview.',
      source: {
        url: `${docs}/register-and-tag-a-website`,
        read: '2026-12-10',
        quote: "publytics('pageview');",
      },
    },
    {
      id: 'custom-events',
      claim: 'Any other event name is a custom event, with or without props.',
      source: {
        url: `${docs}/how-to-track-custom-events`,
        read: '2026-12-10',
        quote:
          "publytics('event_name', { props: { dimension1: 'dimension1' } } )",
      },
    },
    {
      id: 'custom-dimensions',
      claim:
        'Custom dimensions go under props, and their names use letters, digits and underscores only.',
      source: {
        url: `${docs}/how-to-track-custom-dimensions`,
        read: '2026-12-10',
        quote:
          'Only alphanumeric and underscore characters are allowed in the dimension name.',
      },
    },
    {
      id: 'several-sites',
      claim:
        'data-domain takes several site IDs separated by commas, and every event goes to each of them.',
      source: {
        url: `${docs}/how-to-use-multiple-tracking-script`,
        read: '2026-12-10',
        quote: 'insert it with as a comma separated list',
      },
    },
    {
      id: 'props-limits',
      claim:
        'Props must be scalar values, up to 100 per event, each value under 2,000 characters.',
      source: {
        url: 'https://github.com/elbwalker/walkerOS/blob/db50cac3fcc7a289a43dbbffa95ec4d73488af62/packages/web/destinations/publytics/VENDOR.md',
        read: '2026-12-10',
        quote: 'props must be scalar, up to 100 per event',
      },
    },
  ],
};

type Fact = (typeof publytics.facts)[number];

function withFact(change: (fact: Fact) => Record<string, unknown>) {
  return { facts: [change(publytics.facts[1])] };
}

function withSource(source: Record<string, unknown>) {
  return withFact((fact) => ({
    ...fact,
    source: { ...fact.source, ...source },
  }));
}

describe('VendorFactsSchema', () => {
  it('accepts the Publytics destination facts with a recheck date', () => {
    expect(VendorFactsSchema.safeParse(publytics).success).toBe(true);
  });

  it.each([
    ['an unknown key at the root', { ...publytics, note: 'x' }, []],
    [
      'an unknown key in a fact',
      withFact((fact) => ({ ...fact, ours: 'x' })),
      ['facts', 0],
    ],
    [
      'an unknown key in the source',
      withSource({ path: 'x' }),
      ['facts', 0, 'source'],
    ],
    ['no facts', { facts: [] }, ['facts']],
    [
      'a month that does not exist',
      withSource({ read: '2026-13-01' }),
      ['facts', 0, 'source', 'read'],
    ],
    [
      'a date without leading zeros',
      withSource({ read: '2026-1-1' }),
      ['facts', 0, 'source', 'read'],
    ],
    [
      'an http URL',
      withSource({ url: 'http://a.example/x' }),
      ['facts', 0, 'source', 'url'],
    ],
    [
      'an id that is not kebab-case',
      withFact((fact) => ({ ...fact, id: 'Bad_Id' })),
      ['facts', 0, 'id'],
    ],
    [
      'two facts with the same id',
      {
        facts: [
          { ...publytics.facts[1], id: 'a' },
          { ...publytics.facts[2], id: 'a' },
        ],
      },
      ['facts', 1, 'id'],
    ],
    [
      'an empty quote',
      withSource({ quote: '' }),
      ['facts', 0, 'source', 'quote'],
    ],
  ])('refuses %s', (_case, input, path) => {
    const result = VendorFactsSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toContainEqual(
      path,
    );
  });

  it('names a duplicate id in its issue', () => {
    const result = VendorFactsSchema.safeParse({
      facts: [publytics.facts[1], publytics.facts[1]],
    });
    expect(result.error?.issues[0].message).toBe(
      'duplicate fact id pageview-event',
    );
  });

  it('publishes a closed JSON Schema', () => {
    expect(vendorFactsJsonSchema).toMatchObject({
      additionalProperties: false,
      properties: {
        facts: {
          items: {
            additionalProperties: false,
            properties: { source: { additionalProperties: false } },
          },
        },
      },
    });
  });
});
