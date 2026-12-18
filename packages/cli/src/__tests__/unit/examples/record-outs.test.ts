import fs from 'fs';
import os from 'os';
import path from 'path';
import { validateFlowConfig } from '../../../config/validators.js';
import {
  RecordFlipError,
  recordOuts,
} from '../../helpers/simulate-examples.js';

const SENT = [
  [
    'sendServer',
    'https://region1.google-analytics.com/mp/collect',
    '{"events":[{"name":"purchase"}]}',
  ],
];

const DROPPED = [['return', false]];
const PASSED = [['return', { event: { name: 'order complete' } }]];

const dirs: string[] = [];

function flowFile(outs: Record<string, unknown>): string {
  const event = {
    name: 'order complete',
    entity: 'order',
    action: 'complete',
    id: 'ev-1',
    timestamp: 1700000000000,
    consent: { analytics: true },
    user: { device: 'd3v1c3' },
  };
  const examples = Object.fromEntries(
    Object.entries(outs).map(([name, out]) => [
      name,
      { title: name, description: 'An order.', in: event, out },
    ]),
  );
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'record-outs-'));
  dirs.push(dir);
  const file = path.join(dir, 'flow.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      version: 4,
      $schema: 'https://www.walkeros.io/schema/flow/v4.json',
      variables: { measurementId: 'G-TEST123' },
      flows: {
        default: {
          config: { platform: 'server' },
          destinations: {
            ga4: {
              package: '@walkeros/server-destination-ga4',
              config: { settings: { measurementId: '$var.measurementId' } },
              examples,
            },
          },
        },
      },
    }),
  );
  return file;
}

function outsOf(file: string): Record<string, unknown> {
  const config = validateFlowConfig(JSON.parse(fs.readFileSync(file, 'utf8')));
  const examples = config.flows.default?.destinations?.ga4?.examples ?? {};
  return Object.fromEntries(
    Object.entries(examples).map(([name, example]) => [name, example.out]),
  );
}

describe('recordOuts', () => {
  afterEach(() => {
    for (const dir of dirs.splice(0))
      fs.rmSync(dir, { recursive: true, force: true });
  });

  it('writes a changed out in place as it compares: no trace, the version as a placeholder', () => {
    const file = flowFile({ orderComplete: SENT, orderWithoutCurrency: [] });

    recordOuts(
      file,
      new Map([
        [
          'default.destinations.ga4.orderComplete',
          [
            [
              'sendServer',
              'https://region1.google-analytics.com/mp/collect',
              '{"events":[{"name":"purchase","params":{"value":149.8}}],"trace":"9f2c","source":{"release":{"default":"4.11.0"}}}',
            ],
          ],
        ],
      ]),
    );

    expect(outsOf(file)).toEqual({
      orderComplete: [
        [
          'sendServer',
          'https://region1.google-analytics.com/mp/collect',
          '{"events":[{"name":"purchase","params":{"value":149.8}}],"source":{"release":{"default":"<walkerOS version>"}}}',
        ],
      ],
      orderWithoutCurrency: [],
    });
  });

  it.each([
    ['not sent to sent', [], SENT],
    ['sent to not sent', SENT, []],
    ['a dropped event to a passed one', DROPPED, PASSED],
    ['a passed event to a dropped one', PASSED, DROPPED],
  ])(
    'refuses to flip %s, naming the file, step and example, and writes nothing',
    (_, before, after) => {
      const file = flowFile({
        orderComplete: SENT,
        orderWithoutCurrency: before,
      });
      const untouched = fs.readFileSync(file, 'utf8');

      const record = () =>
        recordOuts(
          file,
          new Map([
            ['default.destinations.ga4.orderComplete', SENT],
            ['default.destinations.ga4.orderWithoutCurrency', after],
          ]),
        );

      expect(record).toThrow(RecordFlipError);
      expect(record).toThrow(file);
      expect(record).toThrow('default.destinations.ga4.orderWithoutCurrency');
      expect(fs.readFileSync(file, 'utf8')).toBe(untouched);
    },
  );

  it('keeps everything in the file but the recorded out as it was', () => {
    const file = flowFile({ orderComplete: [], orderWithoutCurrency: SENT });
    const recorded = [
      ['sendServer', 'https://region1.google-analytics.com/mp/collect'],
    ];
    const expected: unknown = JSON.parse(
      fs
        .readFileSync(file, 'utf8')
        .replace(JSON.stringify(SENT), JSON.stringify(recorded)),
    );

    recordOuts(
      file,
      new Map([['default.destinations.ga4.orderWithoutCurrency', recorded]]),
    );

    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(expected);
  });

  it.each([
    [
      'a result for an example the file does not have',
      'default.destinations.ga4.renamed',
      [],
      'no example default.destinations.ga4.renamed',
    ],
    [
      'a result that is not a list of effects',
      'default.destinations.ga4.orderComplete',
      { sent: true },
      'default.destinations.ga4.orderComplete result is not a list of effects',
    ],
  ])('refuses %s, and writes nothing', (_, key, result, message) => {
    const file = flowFile({ orderComplete: [] });
    const untouched = fs.readFileSync(file, 'utf8');

    expect(() =>
      recordOuts(file, new Map<string, unknown>([[key, result]])),
    ).toThrow(`${file}: ${message}`);
    expect(fs.readFileSync(file, 'utf8')).toBe(untouched);
  });
});
