import { createMockLogger } from '@walkeros/core';
import {
  buildDetailFromServices,
  hasExplicitDecision,
  setupV2Adapter,
} from '../lib/v2';
import type { Settings, UsercentricsV2Service } from '../types';
import {
  ConsentCall,
  createMockElb,
  createMockWindow,
  makeUcUi,
  makeV2Service,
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

describe('hasExplicitDecision', () => {
  test('returns true when any service has an explicit history entry', () => {
    const services: UsercentricsV2Service[] = [
      makeV2Service('essential', true, 'implicit'),
      makeV2Service('marketing', true, 'explicit'),
    ];
    expect(hasExplicitDecision(services)).toBe(true);
  });

  test('returns false when every history entry is implicit', () => {
    const services: UsercentricsV2Service[] = [
      makeV2Service('essential', true, 'implicit'),
      makeV2Service('marketing', false, 'implicit'),
    ];
    expect(hasExplicitDecision(services)).toBe(false);
  });

  test('returns false when history is missing or empty', () => {
    const services: UsercentricsV2Service[] = [
      { categorySlug: 'essential', consent: { status: true } },
      { categorySlug: 'marketing', consent: { status: false, history: [] } },
    ];
    expect(hasExplicitDecision(services)).toBe(false);
  });

  test('is case-insensitive on the type value', () => {
    // The live SDK can report the consent type in upper case ('EXPLICIT').
    // hasExplicitDecision lowercases before comparing, so an uppercase entry
    // still counts as an explicit decision. JSON-parse a fixture so the
    // uppercase value reaches the helper as a UsercentricsV2Service without a
    // literal-narrowing cast.
    const services: UsercentricsV2Service[] = JSON.parse(
      JSON.stringify([
        {
          categorySlug: 'marketing',
          consent: {
            status: true,
            history: [{ type: 'EXPLICIT', status: true }],
          },
        },
      ]),
    );
    expect(hasExplicitDecision(services)).toBe(true);
  });
});

describe('buildDetailFromServices', () => {
  test('explicit history → type explicit, strict-AND ucCategory, no per-service keys', () => {
    const services: UsercentricsV2Service[] = [
      makeV2Service('essential', true, 'explicit', 'Essential Cookie'),
      makeV2Service('marketing', true, 'explicit', 'Google Ads'),
      makeV2Service('marketing', false, 'implicit', 'Meta Pixel'),
    ];

    const detail = buildDetailFromServices(services);

    // marketing has one denied service → category denied (strict AND); the
    // named services publish no keys of their own.
    expect(detail).toEqual({
      event: 'consent_status',
      type: 'explicit',
      ucCategory: { essential: true, marketing: false },
    });
  });

  test('only-implicit history → type implicit', () => {
    const services: UsercentricsV2Service[] = [
      makeV2Service('essential', true, 'implicit'),
      makeV2Service('marketing', false, 'implicit'),
    ];

    const detail = buildDetailFromServices(services);

    expect(detail.type).toBe('implicit');
    expect(detail.ucCategory).toEqual({ essential: true, marketing: false });
  });
});

describe('setupV2Adapter (official events)', () => {
  let consentCalls: ConsentCall[];
  let mockElb: ReturnType<typeof createMockElb>;

  beforeEach(() => {
    consentCalls = [];
    mockElb = createMockElb(consentCalls);
  });

  function run(
    mockWindow: MockWindow,
    settings: Settings = buildSettings(),
  ): () => void {
    return setupV2Adapter({
      window: mockWindow as unknown as Window & typeof globalThis,
      elb: mockElb,
      settings,
      logger: createMockLogger(),
      forced: false,
    });
  }

  test('UC_UI_INITIALIZED with explicit history publishes (default explicitOnly)', () => {
    const mockWindow = createMockWindow();
    mockWindow.__setUcUi(
      makeUcUi([
        makeV2Service('essential', true, 'explicit'),
        makeV2Service('marketing', false, 'explicit'),
      ]),
    );

    const cleanup = run(mockWindow);

    // The initial static read already published once because UC_UI is set.
    expect(mockElb).toHaveBeenCalledTimes(1);
    mockElb.mockClear();

    mockWindow.__dispatchInitialized();

    expect(mockElb).toHaveBeenCalledWith('walker consent', {
      essential: true,
      marketing: false,
    });
    expect(mockElb).toHaveBeenCalledTimes(1);

    cleanup();
  });

  test('UC_UI_INITIALIZED with only-implicit history (first visit) does NOT publish', () => {
    const mockWindow = createMockWindow();
    mockWindow.__setUcUi(
      makeUcUi([
        makeV2Service('essential', true, 'implicit'),
        makeV2Service('marketing', false, 'implicit'),
      ]),
    );

    const cleanup = run(mockWindow);
    mockWindow.__dispatchInitialized();

    expect(mockElb).not.toHaveBeenCalled();

    cleanup();
  });

  test('UC_UI_CMP_EVENT type ACCEPT_ALL re-reads and publishes', () => {
    const mockWindow = createMockWindow();
    mockWindow.__setUcUi(
      makeUcUi([
        makeV2Service('essential', true, 'explicit'),
        makeV2Service('marketing', true, 'explicit'),
      ]),
    );

    const cleanup = run(mockWindow);
    mockElb.mockClear();

    mockWindow.__dispatchCmpEvent({ source: 'button', type: 'ACCEPT_ALL' });

    expect(mockElb).toHaveBeenCalledWith('walker consent', {
      essential: true,
      marketing: true,
    });
    expect(mockElb).toHaveBeenCalledTimes(1);

    cleanup();
  });

  test('UC_UI_CMP_EVENT type CMP_SHOWN does NOT publish', () => {
    const mockWindow = createMockWindow();
    mockWindow.__setUcUi(
      makeUcUi([makeV2Service('marketing', true, 'explicit')]),
    );

    const cleanup = run(mockWindow);
    mockElb.mockClear();

    mockWindow.__dispatchCmpEvent({ source: 'first', type: 'CMP_SHOWN' });

    expect(mockElb).not.toHaveBeenCalled();

    cleanup();
  });

  test('publishes when isInitialized is absent but getServicesBaseInfo is available', () => {
    // Every V2 API method is optional; a deployment may expose
    // getServicesBaseInfo without isInitialized. Consent must still publish
    // rather than be silently suppressed by an absent optional method.
    const mockWindow = createMockWindow();
    mockWindow.__setUcUi(
      makeUcUi([makeV2Service('marketing', true, 'explicit')], {
        isInitialized: undefined,
      }),
    );

    const cleanup = run(mockWindow);

    expect(mockElb).toHaveBeenCalledWith('walker consent', { marketing: true });
    expect(mockElb).toHaveBeenCalledTimes(1);

    cleanup();
  });

  test('static read at init (already initialized) with explicit history publishes the made choice', () => {
    const mockWindow = createMockWindow();
    mockWindow.__setUcUi(
      makeUcUi([
        makeV2Service('essential', true, 'explicit'),
        makeV2Service('marketing', false, 'explicit'),
      ]),
    );

    const cleanup = run(mockWindow);

    expect(mockElb).toHaveBeenCalledWith('walker consent', {
      essential: true,
      marketing: false,
    });
    expect(mockElb).toHaveBeenCalledTimes(1);

    cleanup();
  });

  test('explicitOnly=false publishes even an implicit static snapshot', () => {
    const mockWindow = createMockWindow();
    mockWindow.__setUcUi(
      makeUcUi([
        makeV2Service('essential', true, 'implicit'),
        makeV2Service('marketing', false, 'implicit'),
      ]),
    );

    const cleanup = run(mockWindow, buildSettings({ explicitOnly: false }));

    expect(mockElb).toHaveBeenCalledWith('walker consent', {
      essential: true,
      marketing: false,
    });
    expect(mockElb).toHaveBeenCalledTimes(1);

    cleanup();
  });

  test('strict AND across services in one category (one denied → category denied)', () => {
    const mockWindow = createMockWindow();
    mockWindow.__setUcUi(
      makeUcUi([
        makeV2Service('marketing', true, 'explicit'),
        makeV2Service('marketing', false, 'explicit'),
        makeV2Service('essential', true, 'explicit'),
      ]),
    );

    const cleanup = run(mockWindow);

    expect(mockElb).toHaveBeenCalledWith('walker consent', {
      essential: true,
      marketing: false,
    });
    expect(mockElb).toHaveBeenCalledTimes(1);

    cleanup();
  });

  test('cleanup removes both UC_UI_INITIALIZED and UC_UI_CMP_EVENT listeners', () => {
    const mockWindow = createMockWindow();
    mockWindow.__setUcUi(
      makeUcUi([makeV2Service('marketing', true, 'explicit')]),
    );

    const cleanup = run(mockWindow);
    cleanup();
    mockElb.mockClear();

    mockWindow.__dispatchInitialized();
    mockWindow.__dispatchCmpEvent({ source: 'button', type: 'ACCEPT_ALL' });

    expect(mockElb).not.toHaveBeenCalled();

    expect(mockWindow.removeEventListener).toHaveBeenCalledWith(
      'UC_UI_INITIALIZED',
      expect.any(Function),
    );
    expect(mockWindow.removeEventListener).toHaveBeenCalledWith(
      'UC_UI_CMP_EVENT',
      expect.any(Function),
    );

    cleanup();
  });
});
