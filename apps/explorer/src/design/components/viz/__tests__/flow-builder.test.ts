import {
  FLOW_OPTIONS,
  FLOW_START,
  buildFlow,
  flowPrompt,
  optionKey,
  toggleOption,
  type FlowOption,
  type FlowSelection,
} from '../data/flow-builder';
import { changedLines, formatJson } from '../parts/json';

const SERVER: FlowSelection = { ...FLOW_START, platform: 'server' };
const EMPTY: FlowSelection = { ...FLOW_START, picked: [] };

function option(key: string): FlowOption {
  const found = FLOW_OPTIONS.find((item) => optionKey(item) === key);
  if (!found) throw new Error(`no option ${key}`);
  return found;
}

describe('flow builder data', () => {
  it('names every option once, and starts with options it has', () => {
    const keys = FLOW_OPTIONS.map(optionKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(FLOW_START.picked.filter((key) => !keys.includes(key))).toEqual([]);
  });

  // Both send only events a rule maps.
  it.each(['linkedin', 'x'])('server %s maps an order', (step) => {
    const flow = buildFlow({
      ...SERVER,
      mapping: false,
      picked: [`server.destination.${step}`],
    });

    expect(JSON.stringify(flow)).toContain(
      '"mapping":{"order":{"complete":{}}}',
    );
  });

  it('puts consent, settings and mapping inside config', () => {
    expect(buildFlow(FLOW_START)).toEqual({
      $schema: 'https://walkeros.io/schema/flow/v4.json',
      version: 4,
      flows: {
        web: {
          config: { platform: 'web' },
          sources: {
            browser: {
              package: '@walkeros/web-source-browser',
              primary: true,
              config: { settings: { pageview: true } },
            },
            usercentrics: { package: '@walkeros/web-source-cmp-usercentrics' },
          },
          destinations: {
            ga4: {
              package: '@walkeros/web-destination-gtag',
              config: {
                consent: { analytics: true },
                loadScript: true,
                settings: {
                  ga4: { measurementId: '$env.GA4_MEASUREMENT_ID' },
                },
                mapping: { order: { complete: { name: 'purchase' } } },
              },
            },
            metapixel: {
              package: '@walkeros/web-destination-meta',
              config: {
                consent: { marketing: true },
                loadScript: true,
                settings: { pixelId: '$env.META_PIXEL_ID' },
                mapping: { order: { complete: { name: 'Purchase' } } },
              },
            },
          },
        },
      },
    });
  });

  it('chains every source through the transformers in order', () => {
    const both = toggleOption(
      SERVER,
      option('server.transformer.cookielessid'),
    );
    expect(buildFlow(both)).toMatchObject({
      flows: {
        server: {
          sources: { express: { next: 'botdetection' } },
          transformers: {
            botdetection: { next: 'cookielessid' },
            cookielessid: {
              package: '@walkeros/server-transformer-fingerprint',
            },
          },
        },
      },
    });
  });

  it('keeps one consent tool: the last one picked', () => {
    const next = toggleOption(FLOW_START, option('web.source.cookiebot'));
    expect(next.picked).toContain('web.source.cookiebot');
    expect(next.picked).not.toContain('web.source.usercentrics');
    expect(next.picked).toContain('web.source.browser');
    expect(
      toggleOption(next, option('web.source.cookiebot')).picked,
    ).not.toContain('web.source.cookiebot');
  });

  it('stays a flow and a sentence with nothing picked', () => {
    expect(buildFlow(EMPTY)).toMatchObject({
      flows: { web: { config: { platform: 'web' } } },
    });
    expect(flowPrompt(EMPTY)).toBe('Set up walkerOS in the browser.');
  });

  it('asks for what is picked, with the consent each tool needs', () => {
    expect(flowPrompt(SERVER)).toBe(
      "Set up walkerOS on the server with Express, sending to GA4, Meta CAPI and BigQuery. Add Bot detection. GA4 needs analytics consent. Meta CAPI needs marketing consent. Map order complete to each vendor's purchase event.",
    );
    expect(flowPrompt({ ...SERVER, consent: false, mapping: false })).toBe(
      'Set up walkerOS on the server with Express, sending to GA4, Meta CAPI and BigQuery. Add Bot detection.',
    );
  });
});

describe('formatJson', () => {
  it('prints JSON that parses back to the same flow', () => {
    for (const selection of [FLOW_START, SERVER, EMPTY]) {
      const flow = buildFlow(selection);
      expect(JSON.parse(formatJson(flow))).toEqual(flow);
    }
    const awkward = { a: { b: { c: { d: 'x,"y":{}', e: [], f: {} } } } };
    expect(JSON.parse(formatJson(awkward))).toEqual(awkward);
  });
});

describe('changedLines', () => {
  it('finds the inserted block, and none for a removal', () => {
    expect(changedLines(['a', 'd'], ['a', 'b', 'c', 'd'])).toEqual([1, 3]);
    expect(changedLines(['a', 'b', 'c', 'd'], ['a', 'd'])).toEqual([1, 1]);
    expect(changedLines(['a'], ['a'])).toEqual([1, 1]);
  });
});
