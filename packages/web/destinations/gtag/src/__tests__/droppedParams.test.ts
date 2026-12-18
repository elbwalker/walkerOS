import type { Logger, Mapping } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { clone, getEvent, Level } from '@walkeros/core';
import { destinationGtag } from '..';
import { examples } from '../dev';

describe('GA4 parameter names the mapping cannot carry', () => {
  it('sends the event without the parameter and writes one ERROR line per cause', async () => {
    const levels: Logger.Level[] = [];
    const gtag = jest.fn();
    const env = clone(examples.env.push);
    env.window.gtag = gtag;
    const { elb } = await startFlow({
      // The default level: only ERROR lines reach the handler.
      logger: { handler: (level) => levels.push(level) },
      destinations: {
        gtag: {
          code: { ...destinationGtag, env },
          config: {
            settings: { ga4: { measurementId: 'G-DROPPED' } },
            mapping: {
              product: {
                view: {
                  data: { map: { 'a-b': 'data.id', 'a.b': 'data.name' } },
                },
              },
            },
          },
        },
      },
    });

    const first = await elb(getEvent('product view'));
    const second = await elb(getEvent('product view'));

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    const sent = gtag.mock.calls.filter(([command]) => command === 'event');
    expect(sent).toHaveLength(2);
    expect(sent[0][2]).toEqual({ a_b: 'ers', send_to: 'G-DROPPED' });
    // The second occurrence within the window is counted, not logged.
    expect(levels.filter((level) => level === Level.ERROR)).toHaveLength(1);
  });

  const values = (count: number) =>
    Object.fromEntries(
      Array.from({ length: count }, (_, i) => [`p${i}`, { value: i }]),
    );

  it.each<[string, string | undefined, Mapping.Map, string[]]>([
    ['26 parameters', undefined, values(26), ['params (over 25)']],
    [
      'a value over 100 characters',
      undefined,
      { long_text: { value: 'x'.repeat(101) } },
      ['params.long_text (over 100 characters)'],
    ],
    [
      'a page_title within its 300',
      undefined,
      { page_title: { value: 'x'.repeat(101) } },
      [],
    ],
    [
      'a page_location over its 1000',
      undefined,
      { page_location: { value: 'x'.repeat(1001) } },
      ['params.page_location (over 1000 characters)'],
    ],
    [
      'a name over 40 characters',
      'e'.repeat(41),
      { a: { value: 1 } },
      ['name (over 40 characters)'],
    ],
    [
      'the reserved user_id',
      undefined,
      { user_id: 'user.id' },
      ['params.user_id (reserved by GA4)'],
    ],
  ])(
    'sends the event as mapped and writes one WARN line: %s',
    async (_, name, map, crossed) => {
      const warns: string[] = [];
      const gtag = jest.fn();
      const env = clone(examples.env.push);
      env.window.gtag = gtag;
      const { elb } = await startFlow({
        logger: {
          level: 'WARN',
          handler: (level, message) => {
            if (level === Level.WARN) warns.push(message);
          },
        },
        destinations: {
          gtag: {
            code: { ...destinationGtag, env },
            config: {
              settings: { ga4: { measurementId: 'G-LIMITS' } },
              mapping: { product: { view: { name, data: { map } } } },
            },
          },
        },
      });

      const result = await elb(getEvent('product view'));

      expect(result.ok).toBe(true);
      const [[, sentName, params]] = gtag.mock.calls.filter(
        ([command]) => command === 'event',
      );
      expect(sentName).toBe(name ?? 'product_view');
      expect(Object.keys(params)).toEqual([...Object.keys(map), 'send_to']);
      expect(warns).toEqual(
        crossed.length
          ? [
              expect.stringMatching(
                new RegExp(
                  `^GA4 limits crossed: ${escape(crossed.join(', '))}`,
                ),
              ),
            ]
          : [],
      );
    },
  );
});

/** A literal as a RegExp source. */
function escape(text: string): string {
  return text.replace(/[.()+]/g, '\\$&');
}
