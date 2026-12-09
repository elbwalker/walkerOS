import { createMockLogger } from '@walkeros/core';
import { setupV3Adapter } from '../lib/v3';
import type {
  Settings,
  UsercentricsV3Api,
  UsercentricsV3CategoryData,
  UsercentricsV3CategoryState,
  UsercentricsV3CmpEventDetail,
  UsercentricsV3ConsentData,
  UsercentricsV3ConsentDetails,
} from '../types';
import {
  ConsentCall,
  createMockElb,
  createMockWindow,
  MockWindow,
} from './test-utils';

/**
 * Build a Settings object with defaults matching the source's own defaults.
 * Tests override per-case as needed.
 */
function buildSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    explicitOnly: true,
    categoryMap: {},
    apiVersion: 'auto',
    ...overrides,
  };
}

/**
 * Minimal ConsentData stub. Only `type` is read by the adapter.
 */
function buildConsentData(
  overrides: Partial<UsercentricsV3ConsentData> = {},
): UsercentricsV3ConsentData {
  return {
    type: 'EXPLICIT',
    ...overrides,
  };
}

/**
 * Minimal CategoryData stub.
 */
function buildCategory(
  state: UsercentricsV3CategoryState,
  name: string,
): UsercentricsV3CategoryData {
  return {
    state,
    name,
  };
}

/**
 * Shape of the V3 window API subset the adapter needs. We use jest mocks so
 * each test can swap return values and assert call counts.
 */
interface MockUcCmp extends UsercentricsV3Api {
  isInitialized: jest.Mock<Promise<boolean>, []>;
  getConsentDetails: jest.Mock<Promise<UsercentricsV3ConsentDetails>, []>;
}

/**
 * Attach a __ucCmp mock onto the MockWindow. Because `Window.__ucCmp` is now
 * optional and typed to the local minimal `UsercentricsV3Api`, the mock
 * directly implements that interface — no `as unknown as Usercentrics` cast.
 */
function withUcCmp(mockWindow: MockWindow, ucCmp: MockUcCmp): void {
  (mockWindow as unknown as { __ucCmp: UsercentricsV3Api }).__ucCmp = ucCmp;
}

/**
 * Dispatch any registered window event by name, replaying every handler the
 * adapter registered via addEventListener. Works for the V3 consent event
 * (any custom name), the UC_UI_INITIALIZED lifecycle event, and so on, without
 * needing a name-specific helper on the mock window. The mock's
 * `addEventListener` is a jest.Mock, so we read its call log to find handlers.
 */
function dispatchWindowEvent(
  mockWindow: MockWindow,
  eventName: string,
  event: Event,
): void {
  const win = mockWindow as unknown as {
    addEventListener: jest.Mock<void, [string, (e: Event) => void]>;
    removeEventListener: jest.Mock<void, [string, (e: Event) => void]>;
  };
  const removed = new Set(
    win.removeEventListener.mock.calls
      .filter(([name]) => name === eventName)
      .map(([, handler]) => handler),
  );
  // Replay only handlers that were added and not subsequently removed, so the
  // helper honours cleanup() just like a real dispatch through the DOM bus.
  win.addEventListener.mock.calls
    .filter(([name]) => name === eventName)
    .map(([, handler]) => handler)
    .filter((handler) => !removed.has(handler))
    .forEach((handler) => handler(event));
}

/**
 * Dispatch a V3 `UC_CONSENT` with the committed consent details.
 */
function dispatchConsentEvent(
  mockWindow: MockWindow,
  detail: UsercentricsV3ConsentDetails,
): void {
  dispatchWindowEvent(
    mockWindow,
    'UC_CONSENT',
    new CustomEvent<UsercentricsV3ConsentDetails>('UC_CONSENT', { detail }),
  );
}

/**
 * Let the microtask queue drain so the adapter's awaited
 * getConsentDetails() completes before we assert.
 */
async function flushPromises(): Promise<void> {
  // Fake timers are enabled globally (see web.setup.mjs), so a setTimeout-
  // based flush would never fire. Drain the microtask queue multiple times
  // to cover the adapter's chained awaits (getConsentDetails → parse → elb).
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
}

describe('V3 adapter (setupV3Adapter)', () => {
  let consentCalls: ConsentCall[];
  let mockElb: ReturnType<typeof createMockElb>;

  beforeEach(() => {
    consentCalls = [];
    mockElb = createMockElb(consentCalls);
  });

  describe('post-init static read', () => {
    test('fetches consent via getConsentDetails and maps categories to walkerOS state', async () => {
      const mockWindow = createMockWindow();
      const details: UsercentricsV3ConsentDetails = {
        consent: buildConsentData({ type: 'EXPLICIT' }),
        categories: {
          essential: buildCategory('ALL_ACCEPTED', 'Essential'),
          marketing: buildCategory('ALL_DENIED', 'Marketing'),
          functional: buildCategory('SOME_ACCEPTED', 'Functional'),
        },
      };
      withUcCmp(mockWindow, {
        isInitialized: jest.fn().mockResolvedValue(true),
        getConsentDetails: jest.fn().mockResolvedValue(details),
      });

      const cleanup = setupV3Adapter({
        window: mockWindow as unknown as Window & typeof globalThis,
        elb: mockElb,
        settings: buildSettings(),
        logger: createMockLogger(),
      });
      await flushPromises();

      // Strict AND semantics: only ALL_ACCEPTED → true. SOME_ACCEPTED is partial
      // and must NOT be treated as consent granted.
      expect(mockElb).toHaveBeenCalledWith('walker consent', {
        essential: true,
        marketing: false,
        functional: false,
      });
      expect(mockElb).toHaveBeenCalledTimes(1);

      cleanup();
    });

    test('SOME_ACCEPTED maps to false (strict AND semantics)', async () => {
      const mockWindow = createMockWindow();
      const details: UsercentricsV3ConsentDetails = {
        consent: buildConsentData({ type: 'EXPLICIT' }),
        categories: {
          marketing: buildCategory('SOME_ACCEPTED', 'Marketing'),
          functional: buildCategory('ALL_ACCEPTED', 'Functional'),
        },
      };
      withUcCmp(mockWindow, {
        isInitialized: jest.fn().mockResolvedValue(true),
        getConsentDetails: jest.fn().mockResolvedValue(details),
      });

      const cleanup = setupV3Adapter({
        window: mockWindow as unknown as Window & typeof globalThis,
        elb: mockElb,
        settings: buildSettings(),
        logger: createMockLogger(),
      });
      await flushPromises();

      expect(mockElb).toHaveBeenCalledWith('walker consent', {
        marketing: false,
        functional: true,
      });
      cleanup();
    });

    test('unknown future state (e.g. NO_STATE) maps to false', async () => {
      const mockWindow = createMockWindow();
      const details: UsercentricsV3ConsentDetails = {
        consent: buildConsentData({ type: 'EXPLICIT' }),
        categories: {
          essential: buildCategory('NO_STATE', 'Essential'),
        },
      };
      withUcCmp(mockWindow, {
        isInitialized: jest.fn().mockResolvedValue(true),
        getConsentDetails: jest.fn().mockResolvedValue(details),
      });

      const cleanup = setupV3Adapter({
        window: mockWindow as unknown as Window & typeof globalThis,
        elb: mockElb,
        settings: buildSettings(),
        logger: createMockLogger(),
      });
      await flushPromises();

      expect(mockElb).toHaveBeenCalledWith('walker consent', {
        essential: false,
      });
      cleanup();
    });

    test('skips static read when __ucCmp.isInitialized() resolves false', async () => {
      const mockWindow = createMockWindow();
      const getConsentDetails = jest.fn();
      withUcCmp(mockWindow, {
        isInitialized: jest.fn().mockResolvedValue(false),
        getConsentDetails,
      });

      const cleanup = setupV3Adapter({
        window: mockWindow as unknown as Window & typeof globalThis,
        elb: mockElb,
        settings: buildSettings(),
        logger: createMockLogger(),
      });
      await flushPromises();

      expect(mockElb).not.toHaveBeenCalled();
      expect(getConsentDetails).not.toHaveBeenCalled();

      cleanup();
    });

    test('skips static read when __ucCmp is absent', async () => {
      const mockWindow = createMockWindow();
      // No __ucCmp attached.

      const cleanup = setupV3Adapter({
        window: mockWindow as unknown as Window & typeof globalThis,
        elb: mockElb,
        settings: buildSettings(),
        logger: createMockLogger(),
      });
      await flushPromises();

      expect(mockElb).not.toHaveBeenCalled();

      cleanup();
    });
  });

  describe('static-read error handling (Task D)', () => {
    test('isInitialized() throwing logs one ERROR, publishes nothing, keeps the listener', async () => {
      const mockWindow = createMockWindow();
      const logger = createMockLogger();
      const boom = new Error('transient CMP failure');
      const getConsentDetails = jest.fn();
      withUcCmp(mockWindow, {
        isInitialized: jest.fn().mockRejectedValue(boom),
        getConsentDetails,
      });

      // Must resolve, not reject. Listener stays registered.
      const cleanup = setupV3Adapter({
        window: mockWindow as unknown as Window & typeof globalThis,
        elb: mockElb,
        settings: buildSettings(),
        logger,
      });
      await flushPromises();

      // No consent published (static read failed).
      expect(mockElb).not.toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(logger.error).toHaveBeenCalledWith('consent read failed', {
        error: boom,
      });

      // But the listener is live — a later UC_CONSENT still publishes.
      dispatchConsentEvent(mockWindow, {
        consent: buildConsentData({ type: 'EXPLICIT' }),
        categories: {
          essential: buildCategory('ALL_ACCEPTED', 'Essential'),
        },
      });
      await flushPromises();
      expect(mockElb).toHaveBeenCalledTimes(1);

      cleanup();
    });

    test('getConsentDetails() throwing during the setup read logs one ERROR and publishes nothing', async () => {
      const mockWindow = createMockWindow();
      const logger = createMockLogger();
      const boom = new Error('consent fetch failed');
      withUcCmp(mockWindow, {
        isInitialized: jest.fn().mockResolvedValue(true),
        getConsentDetails: jest.fn().mockRejectedValue(boom),
      });

      expect(
        setupV3Adapter({
          window: mockWindow as unknown as Window & typeof globalThis,
          elb: mockElb,
          settings: buildSettings(),
          logger,
        }),
      ).toBeDefined();
      await flushPromises();

      expect(mockElb).not.toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(logger.error).toHaveBeenCalledWith('consent read failed', {
        error: boom,
      });
    });
  });

  describe('explicitOnly filtering via ConsentData.type', () => {
    test('IMPLICIT consent + explicitOnly=true → no elb call', async () => {
      const mockWindow = createMockWindow();
      withUcCmp(mockWindow, {
        isInitialized: jest.fn().mockResolvedValue(true),
        getConsentDetails: jest.fn().mockResolvedValue({
          consent: buildConsentData({ type: 'IMPLICIT' }),
          categories: {
            essential: buildCategory('ALL_ACCEPTED', 'Essential'),
          },
        } satisfies UsercentricsV3ConsentDetails),
      });

      const cleanup = setupV3Adapter({
        window: mockWindow as unknown as Window & typeof globalThis,
        elb: mockElb,
        settings: buildSettings({ explicitOnly: true }),
        logger: createMockLogger(),
      });
      await flushPromises();

      expect(mockElb).not.toHaveBeenCalled();

      cleanup();
    });

    test('IMPLICIT consent + explicitOnly=false → elb called', async () => {
      const mockWindow = createMockWindow();
      withUcCmp(mockWindow, {
        isInitialized: jest.fn().mockResolvedValue(true),
        getConsentDetails: jest.fn().mockResolvedValue({
          consent: buildConsentData({ type: 'IMPLICIT' }),
          categories: {
            essential: buildCategory('ALL_ACCEPTED', 'Essential'),
          },
        } satisfies UsercentricsV3ConsentDetails),
      });

      const cleanup = setupV3Adapter({
        window: mockWindow as unknown as Window & typeof globalThis,
        elb: mockElb,
        settings: buildSettings({ explicitOnly: false }),
        logger: createMockLogger(),
      });
      await flushPromises();

      expect(mockElb).toHaveBeenCalledTimes(1);
      expect(mockElb).toHaveBeenCalledWith('walker consent', {
        essential: true,
      });

      cleanup();
    });

    test('EXPLICIT consent + explicitOnly=true → elb called', async () => {
      const mockWindow = createMockWindow();
      withUcCmp(mockWindow, {
        isInitialized: jest.fn().mockResolvedValue(true),
        getConsentDetails: jest.fn().mockResolvedValue({
          consent: buildConsentData({ type: 'EXPLICIT' }),
          categories: {
            essential: buildCategory('ALL_ACCEPTED', 'Essential'),
          },
        } satisfies UsercentricsV3ConsentDetails),
      });

      const cleanup = setupV3Adapter({
        window: mockWindow as unknown as Window & typeof globalThis,
        elb: mockElb,
        settings: buildSettings({ explicitOnly: true }),
        logger: createMockLogger(),
      });
      await flushPromises();

      expect(mockElb).toHaveBeenCalledTimes(1);
      expect(mockElb).toHaveBeenCalledWith('walker consent', {
        essential: true,
      });

      cleanup();
    });
  });

  describe('cleanup', () => {
    test('cleanup removes the UC_CONSENT listener', async () => {
      const mockWindow = createMockWindow();
      const getConsentDetails = jest.fn().mockResolvedValue({
        consent: buildConsentData({ type: 'EXPLICIT' }),
        categories: {
          essential: buildCategory('ALL_ACCEPTED', 'Essential'),
        },
      } satisfies UsercentricsV3ConsentDetails);
      withUcCmp(mockWindow, {
        isInitialized: jest.fn().mockResolvedValue(false),
        getConsentDetails,
      });

      const cleanup = setupV3Adapter({
        window: mockWindow as unknown as Window & typeof globalThis,
        elb: mockElb,
        settings: buildSettings(),
        logger: createMockLogger(),
      });
      await flushPromises();

      cleanup();

      expect(mockWindow.removeEventListener).toHaveBeenCalledWith(
        'UC_CONSENT',
        expect.any(Function),
      );

      // After cleanup, a UC_CONSENT no longer publishes.
      dispatchConsentEvent(mockWindow, {
        consent: buildConsentData({ type: 'EXPLICIT' }),
        categories: {
          essential: buildCategory('ALL_ACCEPTED', 'Essential'),
        },
      });
      await flushPromises();

      expect(getConsentDetails).not.toHaveBeenCalled();
      expect(mockElb).not.toHaveBeenCalled();
    });
  });

  describe('no-window / absent CMP resilience (Task E)', () => {
    test('window without __ucCmp and no event: adapter sets up listener, does not throw', async () => {
      const mockWindow = createMockWindow();
      // Neither __ucCmp nor UC_UI attached.

      expect(
        setupV3Adapter({
          window: mockWindow as unknown as Window & typeof globalThis,
          elb: mockElb,
          settings: buildSettings(),
          logger: createMockLogger(),
        }),
      ).toBeDefined();
      await flushPromises();

      expect(mockElb).not.toHaveBeenCalled();
      // Listener should be registered so a late-loading CMP still fires.
      expect(mockWindow.addEventListener).toHaveBeenCalledWith(
        'UC_CONSENT',
        expect.any(Function),
      );
    });
  });
});
