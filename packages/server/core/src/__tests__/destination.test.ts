import type { DestinationServer, Elb } from '../types';
import type { WalkerOS, Collector } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { createEvent } from '@walkeros/core';

// Build-time version define (jest injects the package version). The collector
// stamps source.release with this, so the expectation must track it rather than
// a literal, else it breaks whenever the fixed version group is bumped (release).
declare const __VERSION__: string;

describe('Destination', () => {
  const eventCall = jest.fn();
  const mockPush = jest.fn().mockImplementation((event) => {
    eventCall(event);
  });
  const mockInit = jest.fn();

  let mockEvent: WalkerOS.Event;

  const mockDestination: DestinationServer.Destination = {
    config: {},
    init: mockInit,
    push: mockPush,
    queuePush: [],
    dlq: [],
  };
  let result: Elb.PushResult;

  async function getCollector(custom?: Partial<Collector.InitConfig>) {
    const config = custom || {
      destinations: {
        mock: {
          code: mockDestination,
        },
      },
    };

    const { elb, collector } = await startFlow(config);
    return {
      elb,
      collector,
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    jest.resetModules();

    // Tests set a mapping on the shared mock; every test starts without one.
    mockDestination.config = {};

    mockEvent = createEvent({
      globals: { foo: 'bar' },
      consent: { client: true },
      user: { session: 's3ss10n' },
    });
    // Mirror the collector's source.release provenance stamp: an unconfigured
    // collector stamps source.release = { default: <pkg version> } on push.
    mockEvent.source = {
      ...mockEvent.source,
      release: { default: __VERSION__ },
    };
  });

  test('init call', async () => {
    const { elb, collector } = await getCollector();

    await elb(mockEvent);
    expect(mockInit).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledTimes(1);

    // No init function
    const mockPushNoInit = jest.fn();
    await elb('walker destination', {
      code: { config: {}, push: mockPushNoInit },
      config: {},
    });

    jest.clearAllMocks();
    await elb(mockEvent);
    expect(mockPushNoInit).toHaveBeenCalledTimes(1);

    // Init set to true and should not be called
    const mockInitSkip = jest.fn();
    await elb('walker destination', {
      code: {
        config: { init: true },
        init: mockInitSkip,
        push: mockPush,
      },
      config: { init: true },
    });
    await elb(mockEvent);
    expect(mockInitSkip).toHaveBeenCalledTimes(0);

    // Always trigger init since it returns false
    const mockInitFalse = jest.fn().mockImplementation(() => {
      return false;
    });
    const mockPushFalse = jest.fn();
    await elb('walker destination', {
      code: { config: {}, init: mockInitFalse, push: mockPushFalse },
      config: {},
    });

    // Save config automatically
    const addResult = await elb('walker destination', {
      code: {
        config: {},
        init: jest.fn().mockImplementation(() => {
          return { foo: 'bar' };
        }),
        push: mockPush,
      },
      config: {},
    });
    const destId = Object.keys(addResult.done!)[0];
    const destinationSave = collector.destinations[destId];
    expect(destinationSave.config).toEqual({ foo: 'bar', init: true });

    jest.clearAllMocks();
    await elb(mockEvent);
    expect(mockInitFalse).toHaveBeenCalledTimes(1);
    await elb(mockEvent);
    expect(mockInitFalse).toHaveBeenCalledTimes(2);
    expect(mockPushFalse).not.toHaveBeenCalled();
  });

  test('push', async () => {
    const eventMapping = {
      name: 'NewEventName',
      settings: { something: 'random' },
    };
    const mapping = {
      entity: {
        rename: eventMapping,
      },
    };
    mockDestination.config.mapping = mapping;

    const { elb, collector } = await getCollector({
      destinations: { mock: { code: mockDestination } },
      user: { id: 'us3r' },
      globalsStatic: { foo: 'irrelevant', bar: 'baz' },
      consent: { server: true },
    });

    const changes = {
      consent: { client: true, server: true },
      user: { id: 'us3r', session: 's3ss10n' },
      globals: { foo: 'bar', bar: 'baz' },
    };

    result = await elb(mockEvent);
    expect(mockDestination.push).toHaveBeenCalledTimes(1);
    expect(eventCall).toHaveBeenCalledWith({ ...mockEvent, ...changes });

    jest.clearAllMocks();
    await elb({ ...mockEvent, name: 'entity rename' });
    expect(mockDestination.push).toHaveBeenCalledWith(
      expect.objectContaining({
        ...mockEvent,
        ...changes,
        name: 'NewEventName',
      }),
      expect.objectContaining({
        rule: eventMapping,
      }),
    );
  });

  test('mapping', async () => {
    const eventMapping = { name: 'custom' };
    const mapping = { entity: { action: eventMapping } };

    const { elb, collector } = await getCollector({});
    await elb('walker destination', {
      code: mockDestination,
      config: { mapping },
    });
    result = await elb(mockEvent);

    expect(mockDestination.push).toHaveBeenCalledTimes(1);
    expect(mockDestination.push).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'custom',
      }),
      expect.objectContaining({
        rule: eventMapping,
      }),
    );
  });

  test('mapping data', async () => {
    const { elb } = await getCollector({});

    const eventMapping = { data: { value: 'bar' } };
    elb('walker destination', {
      code: { push: mockPush, config: {} },
      config: { mapping: { entity: { action: eventMapping } } },
    });

    result = await elb(mockEvent);
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'entity action' }),
      expect.objectContaining({
        rule: eventMapping,
        data: 'bar',
      }),
    );
  });

  test('mapping data merge', async () => {
    const { elb } = await getCollector({});

    const eventMapping = { data: { map: { foo: { value: 'bar' } } } };
    elb('walker destination', {
      code: { push: mockPush, config: {} },
      config: {
        data: { map: { foo: { value: 'unknown' }, bar: { value: 'baz' } } },
        mapping: { entity: { action: eventMapping } },
      },
    });

    result = await elb(mockEvent);
    expect(mockPush).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        rule: eventMapping,
        data: {
          foo: 'bar',
          bar: 'baz',
        },
      }),
    );
  });

  test('ignore', async () => {
    mockDestination.config.mapping = { entity: { action: { ignore: true } } };

    const { elb } = await getCollector({
      destinations: { mock: { code: mockDestination } },
    });
    result = await elb(mockEvent);

    expect(mockDestination.push).toHaveBeenCalledTimes(0);
  });

  test('immutable events', async () => {
    let changedByFirst = false;
    const first = jest.fn();
    const fistDestination: DestinationServer.Destination = {
      config: {
        mapping: {
          // Destination will change event
          entity: { action: { name: 'new name' } },
        },
      },
      push: async (event) => {
        // Destination will change event
        event.custom = { foo: 'bar' };
        changedByFirst = true;

        first({ ...event });
      },
    };
    const second = jest.fn();
    const secondDestination: DestinationServer.Destination = {
      config: {},
      push: async (event) => {
        // Make sure the first destination was called before
        if (!changedByFirst) throw Error('wrong execution order');

        second(event);
      },
    };

    const { elb } = await getCollector({
      destinations: {
        fistDestination: { code: fistDestination },
        secondDestination: { code: secondDestination },
      },
    });
    result = await elb(mockEvent);

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledWith({
      ...mockEvent,
      name: 'new name',
      custom: { foo: 'bar' },
    });
    expect(second).toHaveBeenCalledWith({ ...mockEvent });
  });

  test('add with queue', async () => {
    const { elb, collector } = await getCollector({});

    result = await elb(mockEvent);
    expect(result.done).toBeUndefined();
    expect(result.queued).toBeUndefined();
    expect(result.failed).toBeUndefined();
    expect(collector.queue[0]).toEqual(
      expect.objectContaining({
        consent: mockEvent.consent,
        user: mockEvent.user,
        globals: mockEvent.globals,
      }),
    );

    // Update values after pushing the event
    collector.consent = { demo: true };
    collector.user = { id: 'us3r' };
    collector.globals = { foo: 'bar' };

    result = await elb('walker destination', {
      code: mockDestination,
      config: { id: 'later' },
    });
    expect(result.done).toBeDefined();
    expect(result.done!['later']).toBeDefined();
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        consent: { demo: true },
        user: { id: 'us3r', session: 's3ss10n' },
        globals: { foo: 'bar' },
      }),
    );
  });

  test('fail', async () => {
    const initFail: DestinationServer.Destination = {
      config: {},
      push: jest.fn().mockImplementation(() => {
        throw new Error('init kaputt');
      }),
      queuePush: [],
      dlq: [],
    };

    const pushFail: DestinationServer.Destination = {
      config: {},
      push: jest.fn().mockImplementation(() => {
        throw new Error('push kaputt');
      }),
      queuePush: [],
      dlq: [],
    };

    const { elb, collector } = await getCollector({
      destinations: {
        mock: { code: mockDestination },
        initFail: { code: initFail },
        pushFail: { code: pushFail },
      },
    });

    result = await elb('entity action');

    expect(result.ok).toBe(false);
    expect(result.event).toBeDefined();

    // Check done destinations
    expect(result.done).toBeDefined();
    expect(result.done!['mock']).toBeDefined();
    expect(result.done!['mock'].type).toBe('unknown');

    // Check failed destinations
    expect(result.failed).toBeDefined();
    expect(result.failed!['initFail']).toBeDefined();
    expect(result.failed!['initFail'].error).toBeDefined();
    expect(result.failed!['pushFail']).toBeDefined();
    expect(result.failed!['pushFail'].error).toBeDefined();

    // No queued destinations
    expect(result.queued).toBeUndefined();

    // DLQ
    expect(collector.destinations['initFail'].dlq).toContainEqual([
      expect.objectContaining({ name: mockEvent.name }),
      new Error('init kaputt'),
    ]);
    expect(collector.destinations['pushFail'].dlq).toContainEqual([
      expect.objectContaining({ name: mockEvent.name }),
      new Error('push kaputt'),
    ]);
  });

  // @TODO test.skip('queue', async () => {});

  test('consent', async () => {
    const mockPushConsent = jest.fn();
    const destinationConsent: DestinationServer.Destination = {
      config: { consent: { test: true } },
      push: mockPushConsent,
    };

    const { elb, collector } = await getCollector({
      destinations: {
        mock: { code: mockDestination },
        destinationConsent: { code: destinationConsent },
      },
    });

    // An event with its producer's consent is judged by that consent: a
    // collector-wide grant never releases it (one person's grant is not
    // another's). An event without own consent follows the collector's.
    result = await elb(mockEvent);
    expect(result.queued!['destinationConsent']).toBeDefined();

    result = await elb({ ...mockEvent, consent: undefined });
    expect(result.ok).toBe(true);
    expect(result.done).toBeDefined();
    expect(result.done!['mock']).toBeDefined();
    expect(result.queued).toBeDefined();
    expect(result.queued!['destinationConsent']).toBeDefined();

    result = await elb('walker consent', { test: false });
    expect(result.ok).toBe(true);
    expect(result.done).toBeUndefined();
    expect(result.queued).toBeDefined(); // Generalized flush retries queue on every state mutation
    expect(result.failed).toBeUndefined();

    result = await elb('walker consent', { test: true });

    expect(mockPushConsent).toHaveBeenCalledTimes(1);
    expect(mockPushConsent.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        consent: { test: true },
      }),
    );
    expect(result.ok).toBe(true);
    expect(result.done).toBeDefined();
    expect(result.done!['destinationConsent']).toBeDefined();
    expect(collector.destinations['destinationConsent'].queuePush).toEqual([
      expect.objectContaining({
        event: expect.objectContaining({ consent: { client: true } }),
      }),
    ]);
  });

  test('policy', async () => {
    const event = createEvent();
    // Mirror the collector's source.release provenance stamp.
    event.source = { ...event.source, release: { default: __VERSION__ } };

    const policy = {
      name: {
        value: 'new name',
      },
      'data.string': { value: 'bar' },
      'nested.0.entity': { value: 'kid' },
      'data.number': {
        consent: { marketing: true },
      },
      'data.new': { value: 'value' },
      // timing: { value: 'now' }, // @TODO shouldn't be possible
    };

    const destination: DestinationServer.Destination = {
      config: { policy },
      push: async (e) => {
        mockPush(e);
      },
    };

    const { elb } = await getCollector({
      destinations: { destination: { code: destination } },
    });

    await elb(event);

    expect(mockPush).toHaveBeenCalledWith({
      ...event,
      name: 'new name',
      data: expect.objectContaining({ string: 'bar', new: 'value' }),
      nested: [expect.objectContaining({ entity: 'kid' })],
      // timing: 0, // @TODO should be set to default type
    });
    // Redacted due to missing consent: the field is removed, not left undefined.
    expect('number' in mockPush.mock.calls[0][0].data).toBe(false);
  });

  describe('environment integration', () => {
    test('should pass environment to destination push functions', async () => {
      const mockPushWithEnvironment = jest.fn();

      const destination: DestinationServer.Destination = {
        config: {},
        env: { customFunction: () => 'test' },
        push: mockPushWithEnvironment,
      };

      const { elb } = await getCollector({
        destinations: { destination: { code: destination } },
      });

      await elb(mockEvent);

      expect(mockPushWithEnvironment).toHaveBeenCalledWith(
        expect.objectContaining({
          name: mockEvent.name,
        }),
        expect.objectContaining({
          env: expect.objectContaining({
            customFunction: expect.any(Function),
          }),
        }),
      );
    });

    test('should pass environment to destination init functions', async () => {
      const mockInitWithEnvironment = jest.fn();

      const destination: DestinationServer.Destination = {
        config: {},
        env: { customFunction: () => 'test' },
        init: mockInitWithEnvironment,
        push: mockPush,
      };

      const { elb } = await getCollector({
        destinations: { destination: { code: destination } },
      });

      await elb(mockEvent);

      expect(mockInitWithEnvironment).toHaveBeenCalledWith(
        expect.objectContaining({
          env: expect.objectContaining({
            customFunction: expect.any(Function),
          }),
        }),
      );
    });
  });
});
