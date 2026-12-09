import { sourceUsercentrics } from '../index';
import { createMockLogger } from '@walkeros/core';
import type { Logger, Source } from '@walkeros/core';
import { Level } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import type {
  UsercentricsV2Api,
  UsercentricsV2Service,
  UsercentricsV3Api,
  UsercentricsV3CategoryData,
  UsercentricsV3CategoryState,
  UsercentricsV3ConsentData,
  UsercentricsV3ConsentDetails,
} from '../types';
import {
  createMockElb,
  createMockWindow,
  createUsercentricsSource,
  makeUcUi,
  makeV2Service,
  ConsentCall,
  MockWindow,
} from './test-utils';

describe('Usercentrics Source', () => {
  let consentCalls: ConsentCall[];
  let mockElb: ReturnType<typeof createMockElb>;

  beforeEach(() => {
    consentCalls = [];
    mockElb = createMockElb(consentCalls);
  });

  describe('initialization', () => {
    test('initializes without errors', async () => {
      const mockWindow = createMockWindow();

      await expect(
        createUsercentricsSource(mockWindow, mockElb),
      ).resolves.not.toThrow();
    });

    test('returns correct source type', async () => {
      const mockWindow = createMockWindow();
      const source = await createUsercentricsSource(mockWindow, mockElb);

      expect(source.type).toBe('usercentrics');
    });

    test('uses default settings when none provided', async () => {
      const mockWindow = createMockWindow();
      const source = await createUsercentricsSource(mockWindow, mockElb);

      expect(source.config.settings?.explicitOnly).toBe(true);
      expect(source.config.settings?.apiVersion).toBe('auto');
      expect(source.config.settings?.categoryMap).toEqual({});
    });

    test('merges custom settings with defaults', async () => {
      const mockWindow = createMockWindow();
      const source = await createUsercentricsSource(mockWindow, mockElb, {
        settings: {
          explicitOnly: false,
          categoryMap: { essential: 'functional' },
        },
      });

      expect(source.config.settings?.explicitOnly).toBe(false);
      expect(source.config.settings?.categoryMap).toEqual({
        essential: 'functional',
      });
      // Untouched defaults remain.
      expect(source.config.settings?.apiVersion).toBe('auto');
    });

    test('registers official V2 listeners when only UC_UI is present', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([makeV2Service('essential', true, 'explicit')]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v2' },
      });

      expect(mockWindow.addEventListener).toHaveBeenCalledWith(
        'UC_UI_INITIALIZED',
        expect.any(Function),
      );
      expect(mockWindow.addEventListener).toHaveBeenCalledWith(
        'UC_UI_CMP_EVENT',
        expect.any(Function),
      );
    });
  });

  describe('explicit consent filtering', () => {
    test('publishes a returning visitor whose history is explicit (default explicitOnly)', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('marketing', true, 'explicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v2' },
      });

      expect(consentCalls).toHaveLength(1);
      expect(consentCalls[0].consent).toEqual({
        essential: true,
        marketing: true,
      });
    });

    test('suppresses a first-visit implicit-only snapshot under default explicitOnly', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'implicit'),
          makeV2Service('marketing', false, 'implicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v2' },
      });

      expect(consentCalls).toHaveLength(0);
    });

    test('publishes an implicit-only snapshot when explicitOnly=false', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'implicit'),
          makeV2Service('marketing', false, 'implicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v2', explicitOnly: false },
      });

      expect(consentCalls).toHaveLength(1);
      expect(consentCalls[0].consent).toEqual({
        essential: true,
        marketing: false,
      });
    });
  });

  describe('group-level consent (ucCategory)', () => {
    test('maps partial consent via strict-AND aggregation', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('functional', true, 'explicit'),
          makeV2Service('marketing', false, 'explicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v2' },
      });

      expect(consentCalls[0].consent).toEqual({
        essential: true,
        functional: true,
        marketing: false,
      });
    });

    test('matches category map keys case-insensitively', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('functional', true, 'explicit'),
          makeV2Service('marketing', false, 'explicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: {
          apiVersion: 'v2',
          categoryMap: { Functional: 'analytics' },
        },
      });

      expect(consentCalls[0].consent).toEqual({
        essential: true,
        analytics: true,
        marketing: false,
      });
    });

    test('applies custom category mapping', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('functional', true, 'explicit'),
          makeV2Service('marketing', true, 'explicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: {
          apiVersion: 'v2',
          categoryMap: {
            essential: 'functional',
            functional: 'functional',
            marketing: 'marketing',
          },
        },
      });

      expect(consentCalls[0].consent).toEqual({
        functional: true,
        marketing: true,
      });
    });

    test('passes through unmapped categories', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('custom_group', true, 'explicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v2' },
      });

      expect(consentCalls[0].consent).toEqual({
        essential: true,
        custom_group: true,
      });
    });

    test('uses strict AND when multiple categories map to the same group', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('functional', false, 'explicit'),
          makeV2Service('marketing', false, 'explicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: {
          apiVersion: 'v2',
          categoryMap: {
            essential: 'functional',
            functional: 'functional',
          },
        },
      });

      // essential=true, functional=false both map to 'functional'.
      // Strict AND: any deny denies → functional = false.
      expect(consentCalls[0].consent).toEqual({
        functional: false,
        marketing: false,
      });
    });

    test('strict AND: all contributing sources true → target true', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('functional', true, 'explicit'),
          makeV2Service('marketing', false, 'explicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: {
          apiVersion: 'v2',
          categoryMap: {
            essential: 'functional',
            functional: 'functional',
          },
        },
      });

      expect(consentCalls[0].consent).toEqual({
        functional: true,
        marketing: false,
      });
    });
  });

  describe('category-level aggregation across services', () => {
    // The V2 path publishes categories only: named services fold into their
    // category with strict AND, and no per-service key is published.

    test('aggregates multiple services within a category (strict AND)', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('marketing', true, 'explicit', 'Google Analytics'),
          makeV2Service('marketing', false, 'explicit', 'Meta Pixel'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v2' },
      });

      // One denied service in 'marketing' denies the whole category.
      expect(consentCalls[0].consent).toEqual({ marketing: false });
    });

    test('a single accepted service yields its category as true', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit', 'My Custom Service'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v2' },
      });

      expect(consentCalls[0].consent).toEqual({ essential: true });
    });

    test('applies categoryMap to aggregated categories', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('marketing', true, 'explicit', 'Facebook Pixel'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: {
          apiVersion: 'v2',
          categoryMap: { essential: 'functional' },
        },
      });

      expect(consentCalls[0].consent).toEqual({
        functional: true,
        marketing: true,
      });
    });
  });

  describe('event handling', () => {
    test('re-reads and publishes on a UC_UI_CMP_EVENT decision', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('marketing', false, 'explicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v2' },
      });

      // Static read at init published once.
      expect(consentCalls).toHaveLength(1);
      expect(consentCalls[0].consent).toEqual({
        essential: true,
        marketing: false,
      });

      // User accepts marketing; the getter now returns the updated services.
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('marketing', true, 'explicit'),
        ]),
      );
      mockWindow.__dispatchCmpEvent({ source: 'button', type: 'ACCEPT_ALL' });

      expect(consentCalls).toHaveLength(2);
      expect(consentCalls[1].consent).toEqual({
        essential: true,
        marketing: true,
      });
    });

    test('handles consent withdrawal (revocation)', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('marketing', true, 'explicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v2' },
      });

      expect(consentCalls[0].consent).toEqual({
        essential: true,
        marketing: true,
      });

      // User revokes marketing.
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('marketing', false, 'explicit'),
        ]),
      );
      mockWindow.__dispatchCmpEvent({ source: 'button', type: 'SAVE' });

      expect(consentCalls[1].consent).toEqual({
        essential: true,
        marketing: false,
      });
    });

    test('ignores non-decision CMP events', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([makeV2Service('marketing', true, 'explicit')]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v2' },
      });
      const before = consentCalls.length;

      mockWindow.__dispatchCmpEvent({ source: 'first', type: 'CMP_SHOWN' });

      expect(consentCalls).toHaveLength(before);
    });
  });

  describe('cleanup', () => {
    test('destroy removes both official V2 listeners', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([makeV2Service('marketing', true, 'explicit')]),
      );
      const source = await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v2' },
      });

      await source.destroy?.({
        id: 'test',
        config: source.config,
        env: {} as never,
        logger: createMockLogger(),
      });

      expect(mockWindow.removeEventListener).toHaveBeenCalledWith(
        'UC_UI_INITIALIZED',
        expect.any(Function),
      );
      expect(mockWindow.removeEventListener).toHaveBeenCalledWith(
        'UC_UI_CMP_EVENT',
        expect.any(Function),
      );
    });
  });

  describe('apiVersion detection', () => {
    /**
     * Minimal ConsentData stub for V3 fixtures.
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
     * Minimal CategoryData stub for V3 fixtures.
     */
    function buildCategory(
      state: UsercentricsV3CategoryState,
      name: string,
    ): UsercentricsV3CategoryData {
      return { state, name };
    }

    /**
     * V3 API mock surface used by the adapter.
     */
    interface MockUcCmp extends UsercentricsV3Api {
      isInitialized: jest.Mock<Promise<boolean>, []>;
      getConsentDetails: jest.Mock<Promise<UsercentricsV3ConsentDetails>, []>;
    }

    function withUcCmp(mockWindow: MockWindow, ucCmp: MockUcCmp): void {
      (mockWindow as unknown as { __ucCmp: UsercentricsV3Api }).__ucCmp = ucCmp;
    }

    /**
     * Drain the microtask queue so awaited V3 calls settle. Fake timers are
     * on globally, so a setTimeout flush would hang.
     */
    async function flushPromises(): Promise<void> {
      for (let i = 0; i < 5; i++) {
        await Promise.resolve();
      }
    }

    test('auto + both V2 and V3 present: V3 fires, V2 does not', async () => {
      const mockWindow = createMockWindow();

      const v3Details: UsercentricsV3ConsentDetails = {
        consent: buildConsentData({ type: 'EXPLICIT' }),
        categories: {
          essential: buildCategory('ALL_ACCEPTED', 'Essential'),
          marketing: buildCategory('ALL_DENIED', 'Marketing'),
        },
      };
      withUcCmp(mockWindow, {
        isInitialized: jest.fn().mockResolvedValue(true),
        getConsentDetails: jest.fn().mockResolvedValue(v3Details),
      });

      // V2 also present, but should be ignored because __ucCmp wins in auto mode.
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('marketing', true, 'explicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'auto' },
      });
      await flushPromises();

      // V3 fired once with V3-shaped consent (marketing=false, strict AND).
      expect(consentCalls).toHaveLength(1);
      expect(consentCalls[0].consent).toEqual({
        essential: true,
        marketing: false,
      });
    });

    test('auto + only V2 present (explicit history): static read publishes the returning visitor', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('marketing', false, 'explicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'auto' },
      });
      await flushPromises();

      expect(consentCalls).toHaveLength(1);
      expect(consentCalls[0].consent).toEqual({
        essential: true,
        marketing: false,
      });
    });

    test('auto + only V2 present (implicit-only history): first visit does NOT publish', async () => {
      const mockWindow = createMockWindow();
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'implicit'),
          makeV2Service('marketing', false, 'implicit'),
        ]),
      );

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'auto' },
      });
      await flushPromises();

      expect(consentCalls).toHaveLength(0);
    });

    test('auto + neither present: both listeners registered', async () => {
      const mockWindow = createMockWindow();

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'auto' },
      });
      await flushPromises();

      // Nothing fired yet — no static state on either API.
      expect(consentCalls).toHaveLength(0);

      // Both adapter event buses are wired.
      expect(mockWindow.addEventListener).toHaveBeenCalledWith(
        'UC_UI_INITIALIZED',
        expect.any(Function),
      );
      expect(mockWindow.addEventListener).toHaveBeenCalledWith(
        'UC_UI_CMP_EVENT',
        expect.any(Function),
      );

      // V2 API now becomes available with an explicit decision; the
      // UC_UI_INITIALIZED lifecycle event drives the V2 static read.
      mockWindow.__setUcUi(
        makeUcUi([makeV2Service('essential', true, 'explicit')]),
      );
      mockWindow.__dispatchInitialized();

      expect(consentCalls).toHaveLength(1);
      expect(consentCalls[0].consent).toEqual({ essential: true });
    });

    test('apiVersion=v2 + only V3 present: V3 is ignored, V2 listener still works', async () => {
      const mockWindow = createMockWindow();
      const getConsentDetails = jest.fn();
      withUcCmp(mockWindow, {
        isInitialized: jest.fn().mockResolvedValue(true),
        getConsentDetails,
      });

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v2' },
      });
      await flushPromises();

      // V3 must have been skipped entirely.
      expect(getConsentDetails).not.toHaveBeenCalled();
      expect(consentCalls).toHaveLength(0);

      // V2 API becomes available; a decision event drives the V2 read.
      mockWindow.__setUcUi(
        makeUcUi([
          makeV2Service('essential', true, 'explicit'),
          makeV2Service('marketing', false, 'explicit'),
        ]),
      );
      mockWindow.__dispatchCmpEvent({ source: 'button', type: 'ACCEPT_ALL' });

      expect(consentCalls).toHaveLength(1);
      expect(consentCalls[0].consent).toEqual({
        essential: true,
        marketing: false,
      });
    });

    test('apiVersion=v3 + only V2 present: V2 is ignored, V3 listener still works', async () => {
      const mockWindow = createMockWindow();
      const getServicesBaseInfo = jest.fn((): UsercentricsV2Service[] => [
        makeV2Service('essential', true, 'explicit'),
      ]);
      const ucUi: UsercentricsV2Api = {
        isInitialized: () => true,
        getServicesBaseInfo,
      };
      mockWindow.__setUcUi(ucUi);

      await createUsercentricsSource(mockWindow, mockElb, {
        settings: { apiVersion: 'v3' },
      });
      await flushPromises();

      // V2 must have been skipped entirely.
      expect(getServicesBaseInfo).not.toHaveBeenCalled();
      expect(consentCalls).toHaveLength(0);

      // Attach V3 API, then dispatch UC_CONSENT — the V3 listener is active.
      const v3Details: UsercentricsV3ConsentDetails = {
        consent: buildConsentData({ type: 'EXPLICIT' }),
        categories: {
          essential: buildCategory('ALL_ACCEPTED', 'Essential'),
        },
      };
      withUcCmp(mockWindow, {
        isInitialized: jest.fn().mockResolvedValue(true),
        getConsentDetails: jest.fn().mockResolvedValue(v3Details),
      });
      mockWindow.__dispatchConsent(v3Details);
      await flushPromises();

      expect(consentCalls).toHaveLength(1);
      expect(consentCalls[0].consent).toEqual({ essential: true });
    });
  });

  describe('factory side-effect-free (init hygiene)', () => {
    test('factory attaches no listener and emits no consent until init() runs', async () => {
      const mockWindow = createMockWindow();
      // V2 already initialized with an explicit decision: a static read WOULD
      // emit if the factory did it.
      mockWindow.__setUcUi(
        makeUcUi([makeV2Service('essential', true, 'explicit')]),
      );

      const source = await sourceUsercentrics({
        collector: {} as never,
        config: { settings: { apiVersion: 'v2' } },
        env: {
          push: mockElb,
          command: mockElb,
          elb: mockElb,
          window: mockWindow as unknown as Window & typeof globalThis,
          logger: createMockLogger(),
        },
        id: 'test-usercentrics',
        logger: createMockLogger(),
        withScope: async (_r, _resp, body) => body({} as never),
      });

      // Pass-1 factory must be side-effect-free: no listener, no consent emit.
      expect(mockWindow.addEventListener).not.toHaveBeenCalled();
      expect(consentCalls).toHaveLength(0);

      // init() (Pass 2) performs the adapter setup: listeners + static read emit.
      await source.init?.();

      expect(mockWindow.addEventListener).toHaveBeenCalledWith(
        'UC_UI_INITIALIZED',
        expect.any(Function),
      );
      expect(consentCalls).toHaveLength(1);
    });
  });

  describe('no window environment', () => {
    test('handles missing window gracefully', async () => {
      const source = await sourceUsercentrics({
        collector: {} as never,
        config: {},
        env: {
          push: mockElb,
          command: mockElb,
          elb: mockElb,
          window: undefined,
          logger: createMockLogger(),
        },
        id: 'test-usercentrics',
        logger: createMockLogger(),
        withScope: async (_r, _resp, body) => body({} as never),
      });

      expect(source.type).toBe('usercentrics');
      expect(consentCalls).toHaveLength(0);
    });
  });
});

describe('flow start', () => {
  const implicitDetails: UsercentricsV3ConsentDetails = {
    consent: { type: 'IMPLICIT' },
    categories: { essential: { name: 'Essential', state: 'ALL_ACCEPTED' } },
  };

  beforeEach(() => {
    jest.useRealTimers();
  });

  afterEach(() => {
    window.__ucCmp = undefined;
  });

  it('startFlow resolves and later sources start while the CMP read has not settled', async () => {
    // Usercentrics' pre-init placeholder: a call made before the SDK replaces
    // it settles at the swap, a call made on it afterwards never settles.
    const live: UsercentricsV3Api = {
      isInitialized: async () => true,
      getConsentDetails: async () => implicitDetails,
    };
    let replaced = false;
    const never = () => new Promise<never>(() => undefined);
    const placeholder: UsercentricsV3Api = {
      isInitialized: () =>
        replaced
          ? never()
          : new Promise<boolean>((resolve) =>
              setTimeout(() => {
                replaced = true;
                window.__ucCmp = live;
                resolve(true);
              }, 0),
            ),
      getConsentDetails: () =>
        replaced ? never() : Promise.resolve(implicitDetails),
    };
    window.__ucCmp = placeholder;

    const probeInit = jest.fn();
    const probe: Source.Init = async () => ({
      type: 'probe',
      config: {},
      push: async () => ({ ok: true }),
      init: probeInit,
    });

    const { collector } = await startFlow({
      run: false,
      sources: { cmp: { code: sourceUsercentrics }, probe: { code: probe } },
    });

    expect(probeInit).toHaveBeenCalledTimes(1);
    await collector.command('shutdown');
  });
});

describe('V3 consent from UC_CONSENT', () => {
  type ConsentType = 'EXPLICIT' | 'IMPLICIT';
  const v3 = (
    type: ConsentType,
    marketing: UsercentricsV3CategoryState,
  ): UsercentricsV3ConsentDetails => ({
    consent: { type },
    categories: {
      essential: { name: 'Essential', state: 'ALL_ACCEPTED' },
      marketing: { name: 'Marketing', state: marketing },
    },
  });
  const granted = { essential: true, marketing: true };
  const dispatchConsent = (details: UsercentricsV3ConsentDetails) =>
    window.dispatchEvent(new CustomEvent('UC_CONSENT', { detail: details }));
  const dispatchCmpEvent = (type: string) =>
    window.dispatchEvent(
      new CustomEvent('UC_UI_CMP_EVENT', { detail: { type } }),
    );
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

  // The getter answers what the CMP has committed so far, as the real one does.
  let committed: UsercentricsV3ConsentDetails;
  let initialized: boolean;
  const collectors: Array<{ command: (name: string) => Promise<unknown> }> = [];

  async function start(
    options: {
      explicitOnly?: boolean;
      destination?: jest.Mock;
      on?: jest.Mock;
      handler?: Logger.Handler;
    } = {},
  ) {
    const flow = await startFlow({
      run: true,
      ...(options.handler ? { logger: { handler: options.handler } } : {}),
      sources: {
        cmp: {
          code: sourceUsercentrics,
          config: {
            settings: { explicitOnly: options.explicitOnly ?? true },
          },
        },
      },
      ...(options.destination
        ? {
            destinations: {
              probe: {
                code: {
                  type: 'probe',
                  config: { consent: { marketing: true } },
                  push: options.destination,
                  ...(options.on ? { on: options.on } : {}),
                },
              },
            },
          }
        : {}),
    });
    collectors.push(flow.collector);
    return flow;
  }

  beforeEach(() => {
    jest.useRealTimers();
    committed = v3('IMPLICIT', 'ALL_DENIED');
    initialized = true;
    window.__ucCmp = {
      isInitialized: async () => initialized,
      getConsentDetails: async () => committed,
    };
  });

  afterEach(async () => {
    while (collectors.length) await collectors.pop()?.command('shutdown');
    window.__ucCmp = undefined;
  });

  it('an accept click publishes the explicit state from UC_CONSENT although the getter is still implicit at UC_UI_CMP_EVENT', async () => {
    const { collector } = await start();
    dispatchCmpEvent('ACCEPT_ALL');
    await settle();
    committed = v3('EXPLICIT', 'ALL_ACCEPTED');
    dispatchConsent(committed);
    await settle();
    expect(collector.consent).toEqual(granted);
  });

  it("a returning visitor's UC_CONSENT at CMP init publishes the stored decision", async () => {
    initialized = false;
    const { collector } = await start();
    committed = v3('EXPLICIT', 'ALL_ACCEPTED');
    initialized = true;
    dispatchConsent(committed);
    await settle();
    expect(collector.consent).toEqual(granted);
  });

  it('a deny after a grant revokes on the same page', async () => {
    const push = jest.fn();
    const { collector } = await start({ destination: push });
    dispatchConsent(v3('EXPLICIT', 'ALL_ACCEPTED'));
    await settle();
    await collector.push({ name: 'page view' });
    expect(push).toHaveBeenCalledTimes(1);

    dispatchConsent(v3('EXPLICIT', 'ALL_DENIED'));
    await settle();
    await collector.push({ name: 'product view' });
    expect(collector.consent).toEqual({ essential: true, marketing: false });
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('the same explicit state published twice delivers each event once', async () => {
    const push = jest.fn();
    const { collector } = await start({ destination: push });
    await collector.push({ name: 'page view' });
    dispatchConsent(v3('EXPLICIT', 'ALL_ACCEPTED'));
    dispatchConsent(v3('EXPLICIT', 'ALL_ACCEPTED'));
    await settle();
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('the same explicit state from the setup read and UC_CONSENT reaches consent subscribers once', async () => {
    committed = v3('EXPLICIT', 'ALL_ACCEPTED');
    const on = jest.fn();
    await start({ destination: jest.fn(), on });
    await settle();
    dispatchConsent(committed);
    await settle();
    expect(on.mock.calls.filter(([type]) => type === 'consent')).toHaveLength(
      1,
    );
  });

  it('grant, deny, grant: each change reaches consent subscribers', async () => {
    initialized = false;
    const on = jest.fn();
    await start({ destination: jest.fn(), on });
    dispatchConsent(v3('EXPLICIT', 'ALL_ACCEPTED'));
    await settle();
    dispatchConsent(v3('EXPLICIT', 'ALL_DENIED'));
    await settle();
    dispatchConsent(v3('EXPLICIT', 'ALL_ACCEPTED'));
    await settle();
    expect(on.mock.calls.filter(([type]) => type === 'consent')).toHaveLength(
      3,
    );
  });

  it.each<[boolean, ConsentType, Record<string, boolean>]>([
    [true, 'IMPLICIT', {}],
    [true, 'EXPLICIT', granted],
    [false, 'IMPLICIT', granted],
  ])(
    'explicitOnly %s with %s consent publishes %j',
    async (explicitOnly, type, expected) => {
      initialized = false;
      const { collector } = await start({ explicitOnly });
      dispatchConsent(v3(type, 'ALL_ACCEPTED'));
      await settle();
      expect(collector.consent).toEqual(expected);
    },
  );

  it('walkerOS loading after the CMP initialized still gets the stored decision', async () => {
    committed = v3('EXPLICIT', 'ALL_ACCEPTED');
    const { collector } = await start();
    await settle();
    expect(collector.consent).toEqual(granted);
  });

  it('per-service consent in UC_CONSENT publishes category keys only', async () => {
    initialized = false;
    const { collector } = await start();
    const detail = {
      ...v3('EXPLICIT', 'ALL_ACCEPTED'),
      services: {
        ga: {
          name: 'Google Analytics',
          consent: { given: true, type: 'EXPLICIT' },
        },
      },
    };
    window.dispatchEvent(new CustomEvent('UC_CONSENT', { detail }));
    await settle();
    expect(collector.consent).toEqual(granted);
  });

  it('UC_UI_CMP_EVENT alone publishes nothing', async () => {
    initialized = false;
    const { collector } = await start();
    committed = v3('EXPLICIT', 'ALL_ACCEPTED');
    dispatchCmpEvent('ACCEPT_ALL');
    await settle();
    expect(collector.consent).toEqual({});
  });

  describe('failed reads', () => {
    it.each<[string, () => void]>([
      [
        'the setup read rejects',
        () => {
          window.__ucCmp = {
            isInitialized: async () => true,
            getConsentDetails: () => Promise.reject(new Error('CMP down')),
          };
        },
      ],
      [
        'the setup read resolves without consent details',
        () => {
          window.__ucCmp = {
            isInitialized: async () => true,
            getConsentDetails: () => Promise.resolve(undefined),
          };
        },
      ],
    ])('%s: one ERROR line, nothing published', async (_case, arrange) => {
      arrange();
      const errors: Array<{ message: string; scope: string[] }> = [];
      const handler: Logger.Handler = (level, message, _context, scope) => {
        if (level === Level.ERROR) errors.push({ message, scope });
      };
      const { collector } = await start({ handler });
      await settle();
      expect(errors).toEqual([
        { message: 'consent read failed', scope: ['source', 'cmp'] },
      ]);
      expect(collector.consent).toEqual({});
    });

    it('a UC_CONSENT without consent details: one ERROR line, nothing published', async () => {
      initialized = false;
      const errors: string[] = [];
      const handler: Logger.Handler = (level, message) => {
        if (level === Level.ERROR) errors.push(message);
      };
      const { collector } = await start({ handler });
      window.dispatchEvent(new CustomEvent('UC_CONSENT', { detail: {} }));
      await settle();
      expect(errors).toEqual(['consent read failed']);
      expect(collector.consent).toEqual({});
    });
  });
});

describe('apiVersion v2 on a V3 page', () => {
  const message =
    "apiVersion 'v2' on a Usercentrics V3 page: set apiVersion to 'auto'";
  const explicitService = makeV2Service('essential', true, 'explicit');
  const explicitDetails: UsercentricsV3ConsentDetails = {
    consent: { type: 'EXPLICIT' },
    categories: { essential: { name: 'Essential', state: 'ALL_ACCEPTED' } },
  };
  // The V3 script's UC_UI compatibility object answers with Promises.
  const v3CompatUcUi: UsercentricsV2Api = {
    isInitialized: () => Promise.resolve(true),
    getServicesBaseInfo: () => Promise.resolve([explicitService]),
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
  const collectors: Array<{ command: (name: string) => Promise<unknown> }> = [];

  async function start(apiVersion: 'auto' | 'v2') {
    const errors: string[] = [];
    const handler: Logger.Handler = (level, logged) => {
      if (level === Level.ERROR) errors.push(logged);
    };
    const { collector } = await startFlow({
      run: true,
      logger: { handler },
      sources: {
        cmp: { code: sourceUsercentrics, config: { settings: { apiVersion } } },
      },
    });
    collectors.push(collector);
    return { collector, errors };
  }

  beforeEach(() => {
    jest.useRealTimers();
  });

  afterEach(async () => {
    while (collectors.length) await collectors.pop()?.command('shutdown');
    window.UC_UI = undefined;
    window.__ucCmp = undefined;
  });

  it("forced 'v2' on a V3 page logs one ERROR naming apiVersion 'auto' and publishes nothing", async () => {
    window.UC_UI = v3CompatUcUi;
    const { collector, errors } = await start('v2');
    window.dispatchEvent(new Event('UC_UI_INITIALIZED'));
    await settle();
    expect(errors).toEqual([message]);
    expect(collector.consent).toEqual({});
  });

  it("'auto' with the V3 page loading later logs no V2 ERROR and takes consent from V3", async () => {
    const { collector, errors } = await start('auto');
    window.UC_UI = v3CompatUcUi;
    window.__ucCmp = {
      isInitialized: async () => true,
      getConsentDetails: async () => explicitDetails,
    };
    window.dispatchEvent(new Event('UC_UI_INITIALIZED'));
    window.dispatchEvent(
      new CustomEvent('UC_CONSENT', { detail: explicitDetails }),
    );
    await settle();
    expect(errors).toEqual([]);
    expect(collector.consent).toEqual({ essential: true });
  });

  it("forced 'v2' on a genuine V2 page publishes and logs no ERROR", async () => {
    window.UC_UI = {
      isInitialized: () => true,
      getServicesBaseInfo: () => [explicitService],
    };
    const { collector, errors } = await start('v2');
    await settle();
    expect(errors).toEqual([]);
    expect(collector.consent).toEqual({ essential: true });
  });
});
