import type { Destination, Mapping } from '../types';
import { mappedData, withoutRemoved } from '../mapping';
import { getEvent } from '../eventGenerator';
import { createMockLogger } from '../mockLogger';
import { createIngest } from '../types/ingest';
import { createMockCollector } from './helpers/mocks';

describe('mappedData', () => {
  const ruleData: Mapping.Rule = { data: 'data' };

  it.each<
    [
      string,
      Mapping.Config,
      Mapping.Rule | undefined,
      unknown,
      { object: true } | undefined,
      ReturnType<typeof mappedData>,
    ]
  >([
    ['no mapping', {}, undefined, undefined, undefined, { set: false }],
    [
      'config data',
      { data: 'data' },
      undefined,
      { a: 1 },
      undefined,
      { set: true, data: { a: 1 } },
    ],
    ['rule data, undefined', {}, ruleData, undefined, undefined, { set: true }],
    ['rule data, {}', {}, ruleData, {}, undefined, { set: true }],
    [
      'config include',
      { include: ['data'] },
      undefined,
      { data_title: 'x' },
      undefined,
      { set: true, data: { data_title: 'x' } },
    ],
    [
      'rule include [], no config include',
      {},
      { include: [] },
      undefined,
      undefined,
      { set: false },
    ],
    [
      'rule include [] over config include',
      { include: ['data'] },
      { include: [] },
      undefined,
      undefined,
      { set: false },
    ],
    [
      'rule data, a string',
      {},
      ruleData,
      'abc',
      undefined,
      { set: true, data: 'abc' },
    ],
    ['object, a string', {}, ruleData, 'abc', { object: true }, { set: true }],
    ['object, an array', {}, ruleData, ['a'], { object: true }, { set: true }],
    [
      'object, an object',
      {},
      ruleData,
      { a: 1 },
      { object: true },
      { set: true, data: { a: 1 } },
    ],
  ])('set and data: %s', (_, config, rule, data, options, expected) => {
    const context = { config, rule, data, logger: createMockLogger(), id: 'x' };
    expect(
      options ? mappedData(context, options) : mappedData(context),
    ).toStrictEqual(expected);
  });

  it('reports a value that is not an object once, only with object', () => {
    const logger = createMockLogger();
    const context = { config: {}, rule: ruleData, data: 'abc', logger };

    mappedData({ ...context, id: 'x' }, { object: true });
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(
      'Mapped data is not an object and is not sent',
      expect.objectContaining({
        step: 'destination.x',
        code: 'not-sent',
        type: 'string',
      }),
    );

    logger.error.mockClear();
    mappedData({ ...context, id: 'x' });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("accepts a package's own push context", () => {
    type Types = Destination.Types<{ url: string }, { topic?: string }>;
    const read = (context: Destination.PushContext<Types>) =>
      mappedData(context, { object: true });

    expect(
      read({
        collector: createMockCollector(),
        logger: createMockLogger(),
        config: {
          settings: { url: 'https://example.com' },
          mapping: { page: { view: { settings: { topic: 'pages' } } } },
        },
        env: {},
        id: 'x',
        ingest: createIngest('test'),
      }),
    ).toStrictEqual({ set: false });
  });
});

describe('withoutRemoved', () => {
  it("drops the rule's remove paths from a copy of the event", () => {
    const event = getEvent('product view', {
      user: { id: 'u-1', email: 'person@example.com' },
    });
    const written = withoutRemoved(event, { remove: ['user.email', 'nope.x'] });

    expect(written.user).toStrictEqual({ id: 'u-1' });
    expect(written.data).toStrictEqual(event.data);
    expect(event.user.email).toBe('person@example.com');
  });

  it('returns the event itself without a remove', () => {
    const event = getEvent('product view');
    expect(withoutRemoved(event)).toBe(event);
    expect(withoutRemoved(event, { data: 'data' })).toBe(event);
  });
});
