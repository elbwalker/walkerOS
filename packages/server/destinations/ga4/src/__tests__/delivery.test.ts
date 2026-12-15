import type { SendResponse, WalkerOS } from '@walkeros/core';
import { getEvent, Logger } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { destinationGA4 } from '..';
import { examples } from '../dev';
import type { Rule, Settings } from '../types';

type Line = [level: Logger.Level, message: string, context: unknown];

const event = getEvent('order complete', {
  id: 'ev-1',
  timestamp: Date.now(),
  consent: {},
  user: { device: 'k3x9q2m4p7r1s8t0', session: 's1x2y3z4a5b6c7d8' },
});

/** One push through a real collector; `sendServer` is the network seam. */
async function run(
  config: {
    level?: 'ERROR' | 'WARN';
    settings?: Partial<Settings>;
    rule?: Rule;
    answer?: SendResponse;
  } = {},
  input: WalkerOS.DeepPartialEvent = event,
) {
  const lines: Line[] = [];
  const handler: Logger.Handler = (level, message, context) => {
    lines.push([level, message, context]);
  };
  const sendServer = jest.fn().mockResolvedValue(config.answer ?? { data: {} });
  const { collector } = await startFlow({
    logger: { level: config.level ?? 'ERROR', handler },
    destinations: {
      ga4: {
        code: destinationGA4,
        config: {
          settings: { ...examples.minimal.settings, ...config.settings },
          mapping: config.rule && { order: { complete: config.rule } },
        },
        env: { sendServer },
      },
    },
  });
  const result = await collector.push(input);
  await collector.command('shutdown');
  return { result, lines, sendServer };
}

/** The body of the one request sent. */
function sent(sendServer: jest.Mock) {
  expect(sendServer).toHaveBeenCalledTimes(1);
  return JSON.parse(sendServer.mock.calls[0][1]);
}

const warnings = (lines: Line[]) =>
  lines.filter(([level]) => level === Logger.Level.WARN);

/** The entries of the one WARN line naming the limits an event crossed. */
function crossed(lines: Line[]): string[] {
  const [line, ...more] = warnings(lines);
  expect(more).toEqual([]);
  expect(line?.[1]).toMatch(/^GA4 limits crossed: /);
  // An entry's own text holds a comma inside its parentheses.
  return line[1].replace(/^GA4 limits crossed: /, '').split(/, (?![^(]*\))/);
}

describe('delivery', () => {
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = jest.fn(() => {
      throw new Error('a test reached the network');
    });
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it.each<[string, Rule | undefined, Record<string, unknown>]>([
    [
      'nothing mapped',
      undefined,
      { client_id: '669192948.1999348588', session_id: 625562634846502 },
    ],
    [
      'a mapped client_id',
      { data: { map: { client_id: { value: '1234567890.1761581763' } } } },
      { client_id: '1234567890.1761581763' },
    ],
    [
      'a mapped full _ga value',
      {
        data: { map: { client_id: { value: 'GA1.1.1234567890.1761581763' } } },
      },
      { client_id: 'GA1.1.1234567890.1761581763' },
    ],
    [
      'a mapped session_id',
      {
        data: {
          map: { session_id: { value: 's1700000000$o1$g1$t1700000123' } },
        },
      },
      { session_id: 's1700000000$o1$g1$t1700000123' },
    ],
  ])('identity: %s', async (_, rule, expected) => {
    const { lines, sendServer } = await run({ level: 'WARN', rule });

    const body = sent(sendServer);
    const identity = {
      client_id: body.client_id,
      session_id: body.events[0].params.session_id,
    };
    expect(identity).toMatchObject(expected);
    expect(warnings(lines)).toEqual([]);
  });

  it('identity: no client ID fails with missing-input and sends nothing', async () => {
    const { result, sendServer } = await run(
      {},
      { ...event, user: { session: 's1x2y3z4a5b6c7d8' } },
    );

    expect(sendServer).not.toHaveBeenCalled();
    expect(result.failed?.ga4?.reason).toMatchObject({
      code: 'missing-input',
      retryable: false,
      message: expect.stringMatching(/^GA4 needs a client ID/),
    });
  });

  it.each<[string, Rule | undefined, string]>([
    ['user.id', undefined, 'u-42'],
    [
      'a mapped user_id over user.id',
      { data: { map: { user_id: { value: 'crm-1001' } } } },
      'crm-1001',
    ],
  ])('identity: %s', async (_, rule, userId) => {
    const { sendServer } = await run(
      { rule },
      { ...event, user: { ...event.user, id: 'u-42' } },
    );

    expect(sent(sendServer).user_id).toBe(userId);
  });

  it.each<[string, Rule | undefined, unknown, string[]]>([
    [
      'mapped',
      {
        data: {
          map: { params: { map: { engagement_time_msec: { value: 12500 } } } },
        },
      },
      12500,
      [],
    ],
    ['unmapped', undefined, undefined, []],
    [
      'zero',
      {
        data: {
          map: { params: { map: { engagement_time_msec: { value: 0 } } } },
        },
      },
      0,
      [],
    ],
    [
      'not a number',
      {
        data: {
          map: { params: { map: { engagement_time_msec: { value: 'abc' } } } },
        },
      },
      'abc',
      ['params.engagement_time_msec (not a number)'],
    ],
  ])('engagement_time_msec: %s', async (_, rule, expected, entries) => {
    const { lines, sendServer } = await run({ level: 'WARN', rule });

    // A parsed body holds no undefined value: unmapped means no key.
    expect(sent(sendServer).events[0].params.engagement_time_msec).toBe(
      expected,
    );
    expect(warnings(lines).length ? crossed(lines) : []).toEqual(entries);
  });

  it('every event sends timestamp_micros', async () => {
    const { sendServer } = await run(
      {},
      { ...event, timestamp: 1700000000000 },
    );

    expect(sent(sendServer).timestamp_micros).toBe(1700000000000000);
  });

  it('the default name is normalized', async () => {
    const input = getEvent('product add', {
      timestamp: event.timestamp,
      consent: {},
      user: event.user,
    });
    const { lines, sendServer } = await run({ level: 'WARN' }, input);

    expect(sent(sendServer).events[0].name).toBe('product_add');
    expect(warnings(lines)).toEqual([]);
  });

  it('a rule name is sent as written', async () => {
    const { lines, sendServer } = await run({
      level: 'WARN',
      rule: { name: 'Sign Up' },
    });

    expect(sent(sendServer).events[0].name).toBe('Sign Up');
    expect(crossed(lines)).toEqual([
      'name (not letters, digits and underscores)',
    ]);
  });

  it.each<[string, Rule | undefined, WalkerOS.Event, string, string]>([
    [
      'session start without a rule',
      undefined,
      getEvent('session start', {
        timestamp: event.timestamp,
        consent: {},
        user: event.user,
      }),
      'session_start',
      'name session_start (reserved by Google Analytics)',
    ],
    [
      'a rule named first_visit',
      { name: 'first_visit' },
      event,
      'first_visit',
      'name first_visit (reserved by Google Analytics)',
    ],
    [
      'a rule named screen_view',
      { name: 'screen_view' },
      event,
      'screen_view',
      'name screen_view (app streams only)',
    ],
  ])(
    'reserved names are sent and named: %s',
    async (_, rule, input, name, entry) => {
      const { lines, sendServer } = await run({ level: 'WARN', rule }, input);

      expect(sent(sendServer).events[0].name).toBe(name);
      expect(crossed(lines)).toEqual([entry]);
    },
  );

  it('every limit crossed is named once', async () => {
    const userId = 'u'.repeat(257);
    const counted = Object.fromEntries(
      Array.from({ length: 18 }, (_, index) => [`p${index + 1}`, 'v']),
    );
    const params = {
      ga_x: 'a',
      firebase_conversion: 'b',
      'bad-name': 'c',
      long_text: 'x'.repeat(101),
      transaction_id: '',
      value: 'abc',
      engagement_time_msec: 'abc',
      ...counted,
    };
    const rule: Rule = {
      name: 'e'.repeat(41),
      data: {
        map: {
          client_id: { value: 'not-a-ga-id' },
          user_id: { value: userId },
          params: {
            map: Object.fromEntries(
              Object.entries(params).map(([key, value]) => [key, { value }]),
            ),
          },
        },
      },
    };

    const { result, lines, sendServer } = await run({ level: 'WARN', rule });

    expect(result.done?.ga4).toBeDefined();
    const body = sent(sendServer);
    expect(body).toMatchObject({ client_id: 'not-a-ga-id', user_id: userId });
    expect(body.events[0]).toEqual({
      name: 'e'.repeat(41),
      params: { ...params, session_id: 625562634846502 },
    });
    expect(crossed(lines)).toEqual([
      'name (over 40 characters)',
      'params (over 25)',
      'params.firebase_conversion (reserved by Google Analytics)',
      'params.ga_x (reserved prefix ga_)',
      'params.bad-name (not letters, digits and underscores)',
      'params.long_text (over 100 characters)',
      'user_id (over 256 characters)',
      'params.transaction_id (empty)',
      'params.value (not a number)',
      'params.value (without currency)',
      'params.engagement_time_msec (not a number)',
      'client_id (not two numbers or a _ga value)',
    ]);
    const recorded = JSON.stringify(lines);
    expect(recorded).not.toContain(userId);
    expect(recorded).not.toContain('not-a-ga-id');
    expect(recorded).not.toContain('s3cr3t');
    expect(recorded).not.toContain('625562634846502');
  });

  it('an old event is sent and named', async () => {
    const { lines, sendServer } = await run(
      { level: 'WARN' },
      { ...event, timestamp: 1700000000000 },
    );

    expect(sent(sendServer).timestamp_micros).toBe(1700000000000000);
    expect(crossed(lines)).toEqual(['timestamp_micros (older than 72 hours)']);
  });

  it('a body of 130 kB or more is sent and named', async () => {
    const { lines, sendServer } = await run({
      level: 'WARN',
      rule: {
        data: {
          map: { params: { map: { blob: { value: 'x'.repeat(130001) } } } },
        },
      },
    });

    expect(sent(sendServer).events[0].params.blob).toHaveLength(130001);
    expect(crossed(lines)).toEqual([
      'params.blob (over 100 characters)',
      'body (130 kB or more)',
    ]);
  });

  it.each<[string, Rule, string]>([
    [
      'rule data that is no object',
      { data: { value: 'x' } },
      'data (not an object)',
    ],
    [
      'a mapped params that is no object',
      { data: { map: { params: { value: 'x' } } } },
      'params (not an object)',
    ],
    [
      'data keys GA4 does not read',
      {
        data: {
          map: {
            user_properties: { value: 'vip' },
            params: { value: 'x' },
            engagement_time_msec: { value: 5 },
          },
        },
      },
      'data.user_properties (not a key this destination sends), params (not an object), data.engagement_time_msec (not a key this destination sends)',
    ],
  ])('not sent: %s', async (_, rule, error) => {
    const { result, lines, sendServer } = await run({ level: 'WARN', rule });

    expect(result.done?.ga4).toBeDefined();
    const body = sent(sendServer);
    expect(body.client_id).toBe('669192948.1999348588');
    expect(body.events[0].params).toEqual({ session_id: 625562634846502 });
    expect(warnings(lines)).toEqual([]);
    const errors = lines.filter(([level]) => level === Logger.Level.ERROR);
    expect(errors).toHaveLength(1);
    const [[, message, context]] = errors;
    expect(message).toMatch(/^GA4 did not send some mapped values/);
    expect(context).toMatchObject({ code: 'not-sent', error });
    expect(JSON.stringify(lines)).not.toContain('vip');
  });

  const QUERY = '?measurement_id=G-TEST123&api_secret=s3cr3t';
  const VALID = { data: { validationMessages: [] } };

  it.each<[string, Partial<Settings>, string, string | undefined]>([
    [
      'default',
      {},
      'https://region1.google-analytics.com/mp/collect',
      undefined,
    ],
    [
      'global',
      { region: 'global' },
      'https://www.google-analytics.com/mp/collect',
      undefined,
    ],
    [
      'validateOnly',
      { validateOnly: true },
      'https://region1.google-analytics.com/debug/mp/collect',
      'ENFORCE_RECOMMENDATIONS',
    ],
    [
      'validateOnly and global',
      { validateOnly: true, region: 'global' },
      'https://www.google-analytics.com/debug/mp/collect',
      'ENFORCE_RECOMMENDATIONS',
    ],
  ])('endpoint: %s', async (_, settings, url, behavior) => {
    const { sendServer } = await run({ settings, answer: VALID });

    expect(sendServer.mock.calls[0][0]).toBe(url + QUERY);
    const body = sent(sendServer);
    expect(body.validation_behavior).toBe(behavior);
    expect(Object.keys(body).at(-1)).toBe(
      behavior ? 'validation_behavior' : 'events',
    );
  });

  it('validation answer: an empty list is done', async () => {
    const { result } = await run({
      settings: { validateOnly: true },
      answer: VALID,
    });

    expect(result.done?.ga4).toBeDefined();
  });

  it.each<[string, SendResponse, string, string]>([
    [
      'a refusal',
      {
        data: {
          validationMessages: [
            {
              fieldPath: 'events[0].name',
              description: 'x',
              validationCode: 'NAME_RESERVED',
            },
          ],
        },
      },
      'validation',
      'GA4 validation refused the event: NAME_RESERVED events[0].name',
    ],
    [
      'an answer without validationMessages',
      { data: '<html>' },
      'transport',
      'GA4 validation answered without validationMessages',
    ],
  ])('validation answer: %s fails', async (_, answer, code, message) => {
    const { result } = await run({ settings: { validateOnly: true }, answer });

    expect(result.failed?.ga4?.reason).toMatchObject({
      code,
      retryable: false,
      message,
    });
  });

  it('validation answer: init with validateOnly logs one WARN line', async () => {
    const { lines } = await run({
      level: 'WARN',
      settings: { validateOnly: true },
      answer: VALID,
    });

    expect(warnings(lines).map(([, message]) => message)).toEqual([
      'GA4 validateOnly is on: Google records nothing',
    ]);
  });

  const GRANTED = 'GRANTED';
  const DENIED = 'DENIED';

  it.each<
    [
      string,
      Settings['como'],
      WalkerOS.Consent,
      Record<string, string> | undefined,
    ]
  >([
    [
      'default map, marketing',
      undefined,
      { marketing: true },
      { ad_user_data: GRANTED, ad_personalization: GRANTED },
    ],
    [
      'default map, analytics only',
      undefined,
      { analytics: true },
      { ad_user_data: DENIED, ad_personalization: DENIED },
    ],
    [
      'one key for both signals',
      { ads: ['ad_user_data', 'ad_personalization'] },
      { ads: true },
      { ad_user_data: GRANTED, ad_personalization: GRANTED },
    ],
    [
      'one key per signal',
      { ads: ['ad_user_data'], personal: ['ad_personalization'] },
      { ads: true },
      { ad_user_data: GRANTED, ad_personalization: DENIED },
    ],
    [
      'a map naming one signal',
      { ads: 'ad_user_data' },
      { ads: true },
      { ad_user_data: GRANTED },
    ],
    [
      'a map naming no ad signal',
      { analytics: ['analytics_storage'] },
      { analytics: true },
      undefined,
    ],
    ['como false', false, { marketing: true }, undefined],
  ])('ad consent: %s', async (_, como, consent, expected) => {
    const { sendServer } = await run(
      { settings: { como } },
      { ...event, consent },
    );

    // A parsed body holds no undefined value: no consent means no key.
    expect(sent(sendServer).consent).toEqual(expected);
  });
});
