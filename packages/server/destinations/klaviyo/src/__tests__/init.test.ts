const mockSessions: unknown[][] = [];

jest.mock('klaviyo-api', () => ({
  __esModule: true,
  ApiKeySession: class {
    constructor(...args: unknown[]) {
      mockSessions.push(args);
    }
  },
  RetryWithExponentialBackoff: class {
    constructor(public config: unknown) {}
  },
  EventsApi: class {},
  ProfilesApi: class {},
}));

import { destinationKlaviyo } from '..';

describe('init', () => {
  it('throws when apiKey is missing', () => {
    const logger = {
      log: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
      throw: jest.fn((msg: string) => {
        throw new Error(msg);
      }),
    };

    expect(() =>
      destinationKlaviyo.init!({
        config: { settings: {} },
        logger,
        id: 'test',
      } as never),
    ).toThrow('apiKey');
  });

  it.each([
    [10000, { numRetries: 2, maxInterval: 1 }],
    [4000, { numRetries: 2, maxInterval: 0.4 }],
  ])(
    'waits between retries only inside config.timeout %i',
    (timeout, retry) => {
      mockSessions.length = 0;
      destinationKlaviyo.init!({
        config: { timeout, settings: { apiKey: 'pk_test' } },
        logger: { warn: jest.fn() },
        id: 'test',
      } as never);

      expect(mockSessions[0]).toEqual(['pk_test', { config: retry }]);
    },
  );
});
