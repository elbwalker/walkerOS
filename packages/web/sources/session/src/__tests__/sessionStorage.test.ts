import { clearSessionStorage, sessionStorage } from '../lib';
import { storageRead, storageWrite } from '@walkeros/web-core';

// Automatically mock the storage module from web-core
jest.mock('@walkeros/web-core', () => ({
  ...jest.requireActual('@walkeros/web-core'),
  storageRead: jest.fn(),
  storageWrite: jest.fn(),
}));

describe('SessionStorage', () => {
  const w = window;
  const device = 'd3v1c3';

  const mockStorageWrite = storageWrite as jest.Mock;
  const mockStorageRead = storageRead as jest.Mock;

  beforeEach(() => {
    mockStorageWrite.mockReset();
    mockStorageRead.mockReset();

    Object.defineProperty(w, 'performance', {
      value: {
        getEntriesByType: jest.fn().mockReturnValue([{ type: 'navigate' }]),
      },
      writable: true,
    });
  });

  test('Regular first session', () => {
    // Reload with marketing parameter
    expect(sessionStorage()).toStrictEqual({
      isStart: true,
      storage: true,
      id: expect.any(String),
      start: expect.any(Number),
      referrer: expect.any(String),
      updated: expect.any(Number),
      isNew: true,
      device: expect.any(String),
      count: 1,
      runs: 1,
    });
  });

  test('Existing active session', () => {
    const start = Date.now();
    const session = {
      isStart: false,
      storage: true,
      id: 'sessionId',
      start,
      referrer: 'org',
      updated: start,
      isNew: true,
      count: 1,
      runs: 1,
    };

    mockStorageRead
      .mockReturnValue(JSON.stringify(session))
      .mockReturnValueOnce(device);
    jest.advanceTimersByTime(1000);

    const newSession = sessionStorage({});

    expect(newSession).toStrictEqual({
      ...session,
      device,
      updated: start + 1000,
      isStart: false,
      isNew: false,
      runs: 2,
    });
  });

  test('New storage session only', () => {
    // Using window only wouldn't detect a new session
    window.performance.getEntriesByType = jest
      .fn()
      .mockReturnValue([{ type: 'reload' }]);

    const session = sessionStorage();
    expect(session).toStrictEqual(
      expect.objectContaining({
        isStart: true,
        id: expect.any(String),
        device: expect.any(String),
      }),
    );

    expect(session.device).toHaveLength(16);
    expect(session.id).toHaveLength(16);
  });

  test('Existing expired session', () => {
    let now = Date.now();
    const yesterday = now - 1000 * 60 * 60 * 24; // 24 hours ago
    const session = {
      id: 'sessionId',
      start: yesterday,
      referrer: 'org',
      updated: yesterday,
      isStart: false,
      isNew: true,
      count: 1,
      runs: 1,
    };

    mockStorageRead
      .mockReturnValue(JSON.stringify(session))
      .mockReturnValueOnce(device);
    jest.advanceTimersByTime(1000);
    now += 1000;

    const newSession = sessionStorage({ length: 1 });

    expect(newSession).toStrictEqual(
      expect.objectContaining({
        start: now,
        updated: now,
        isStart: true,
        isNew: false,
        device,
        count: 2,
        runs: 1,
      }),
    );

    // Id should be different to previous session
    expect(newSession.id).toHaveLength(16);
  });

  test('Active session with a consumed landing keeps counting runs', () => {
    const start = Date.now();
    const session = {
      isStart: false,
      storage: true,
      id: 'sessionId',
      start,
      updated: start,
      isNew: true,
      count: 1,
      runs: 1,
    };

    mockStorageRead
      .mockReturnValue(JSON.stringify(session))
      .mockReturnValueOnce(device);

    // The URL still carries the UTMs that started this session
    const newSession = sessionStorage({
      url: 'https://www.walkeros.io/?utm_campaign=foo',
      isStart: false,
    });

    expect(newSession).toStrictEqual(
      expect.objectContaining({ id: 'sessionId', isStart: false, runs: 2 }),
    );
  });

  test('Storage Session Options', () => {
    sessionStorage({});
    expect(mockStorageRead).toHaveBeenCalledWith(
      'elbDeviceId',
      'local',
      undefined,
    );
    expect(mockStorageRead).toHaveBeenCalledWith(
      'elbSessionId',
      'local',
      undefined,
    );

    sessionStorage({ deviceKey: 'dKey', sessionKey: 'sKey' });
    expect(mockStorageRead).toHaveBeenCalledWith('dKey', 'local', undefined);
    expect(mockStorageRead).toHaveBeenCalledWith('sKey', 'local', undefined);

    sessionStorage({ deviceStorage: 'session', sessionStorage: 'session' });
    expect(mockStorageRead).toHaveBeenCalledWith(
      'elbDeviceId',
      'session',
      undefined,
    );
    expect(mockStorageRead).toHaveBeenCalledWith(
      'elbSessionId',
      'session',
      undefined,
    );
  });

  test('Storage error', () => {
    mockStorageRead.mockReturnValue('invalid').mockReturnValueOnce('');
    expect(sessionStorage({})).toStrictEqual({
      isStart: true,
      storage: true,
      id: expect.any(String),
      start: expect.any(Number),
      updated: expect.any(Number),
      isNew: true,
      device: expect.any(String),
      referrer: '',
      count: 1,
      runs: 1,
    });
  });

  test('Session write to storage', () => {
    const session = {
      id: 'sessionId',
      start: Date.now(),
      referrer: 'org',
      updated: Date.now(),
      isStart: false,
      isNew: true,
      count: 1,
      runs: 1,
    };

    jest.advanceTimersByTime(1000);
    mockStorageRead.mockReturnValue(JSON.stringify(session));

    sessionStorage({});
    expect(mockStorageWrite).toHaveBeenCalledWith(
      'elbSessionId',
      expect.any(String),
      60,
      'local',
      undefined,
      undefined,
    );
    const write = mockStorageWrite.mock.calls.find(
      ([key]) => key === 'elbSessionId',
    );
    const obj = JSON.parse(write?.[1]);
    expect(obj).toStrictEqual(
      expect.objectContaining({
        start: session.start, // Still the same
        updated: session.updated + 1000, // Updated timestamp
        isNew: false, // Not longer first visit
        runs: 2, // Increased number of runs
      }),
    );
  });

  test('Session update options', () => {
    sessionStorage({});
    expect(mockStorageWrite).toHaveBeenCalledWith(
      'elbSessionId',
      expect.any(String),
      60,
      'local',
      undefined,
      undefined,
    );

    sessionStorage({
      length: 5,
      sessionKey: 'foo',
      sessionStorage: 'session',
    });
    expect(mockStorageWrite).toHaveBeenCalledWith(
      'foo',
      expect.any(String),
      10,
      'session',
      undefined,
      undefined,
    );
  });

  test('Session default data', () => {
    const session = sessionStorage({ data: { foo: 'bar', count: 9001 } });

    expect(session).toStrictEqual(
      expect.objectContaining({
        id: expect.any(String),
        count: 9001,
      }),
    );
  });

  test('Existing active session with new UTM entry', () => {
    const start = Date.now();
    const session = {
      isStart: false,
      storage: true,
      id: 'sessionId',
      start,
      referrer: 'org',
      updated: start,
      marketing: true,
      campaign: 'old',
      isNew: true,
      count: 1,
      runs: 5,
    };

    mockStorageRead.mockImplementation((config) => {
      return { ...config.data, mock: 'window' };
    });

    mockStorageRead
      .mockReturnValue(JSON.stringify(session))
      .mockReturnValueOnce(device);
    jest.advanceTimersByTime(1000);

    const newSession = sessionStorage({
      url: 'https://www.walkeros.io/?utm_campaign=new',
    });

    expect(newSession.id).not.toBe(session.id); // Expect a new session id
    expect(newSession).toStrictEqual({
      storage: true,
      device,
      start: start + 1000,
      updated: start + 1000,
      isStart: true,
      marketing: true,
      referrer: '',
      campaign: 'new',
      id: expect.any(String),
      isNew: false,
      count: 2,
      runs: 1,
    });
  });

  test('Pulse', () => {
    const start = Date.now();
    const session = {
      device,
      isStart: true,
      storage: true,
      id: 'sessionId',
      start,
      referrer: 'org',
      updated: start,
      isNew: true,
      count: 1,
      runs: 1,
    };

    mockStorageRead.mockImplementation((key) => {
      if (key == 'elbDeviceId') return device;
      return JSON.stringify(session);
    });
    jest.advanceTimersByTime(1000);

    const newSession = sessionStorage({ pulse: true });

    expect(newSession).toStrictEqual({
      ...session,
      device,
      updated: start + 1000,
      isStart: false,
      isNew: true,
      runs: 1,
    });
  });

  test('sessionStorage passes StorageEnv to storage functions', () => {
    const mockWindow = {
      performance: {
        getEntriesByType: jest.fn().mockReturnValue([{ type: 'navigate' }]),
      },
      location: { href: 'https://test.com/' },
    } as unknown as Window & typeof globalThis;
    const mockDocument = {
      referrer: '',
    } as unknown as Document;

    sessionStorage({
      window: mockWindow,
      document: mockDocument,
    });

    // Verify storageRead was called with StorageEnv
    expect(mockStorageRead).toHaveBeenCalledWith('elbDeviceId', 'local', {
      window: mockWindow,
      document: mockDocument,
    });
  });

  test('storage expiry dates', () => {
    sessionStorage({ length: 60, deviceAge: 42 });

    expect(mockStorageWrite.mock.calls[0][2]).toBe(60480); // 42 days in minutes
    expect(mockStorageWrite.mock.calls[1][2]).toBe(120); // double the session length
  });

  test('Device ID lives deviceAge days after the last visit', () => {
    const actual = jest.requireActual('@walkeros/web-core');
    mockStorageRead.mockImplementation(actual.storageRead);
    mockStorageWrite.mockImplementation(actual.storageWrite);
    const day = 1000 * 60 * 60 * 24;
    w.localStorage.clear();

    const { device } = sessionStorage();
    jest.advanceTimersByTime(29 * day);
    expect(sessionStorage().device).toBe(device);

    jest.advanceTimersByTime(29 * day); // 58 days old, last visit 29 days ago
    expect(sessionStorage().device).toBe(device);

    jest.advanceTimersByTime(31 * day);
    expect(sessionStorage().device).not.toBe(device);
  });

  test('Clearing cookies reaches the domain and a host-only copy', () => {
    const cookie = jest.spyOn(document, 'cookie', 'set');

    clearSessionStorage({
      deviceStorage: 'cookie',
      sessionStorage: 'cookie',
      domain: 'example.com',
    });

    const written = cookie.mock.calls.map(([value]) => value);
    cookie.mockRestore();
    ['elbDeviceId', 'elbSessionId'].forEach((key) => {
      const cleared = written.filter((c) => c.startsWith(key + '=; max-age=0'));
      expect(cleared.map((c) => c.includes('domain=example.com'))).toEqual([
        true,
        false,
      ]);
    });
  });

  test('Cookie storage with domain', () => {
    sessionStorage({
      deviceStorage: 'cookie',
      sessionStorage: 'cookie',
      domain: 'example.com',
    });

    expect(mockStorageWrite).toHaveBeenCalledWith(
      'elbDeviceId',
      expect.any(String),
      43200, // 30 days in minutes
      'cookie',
      'example.com',
      undefined,
    );
    expect(mockStorageWrite).toHaveBeenCalledWith(
      'elbSessionId',
      expect.any(String),
      60, // double the default session length
      'cookie',
      'example.com',
      undefined,
    );
  });
});
