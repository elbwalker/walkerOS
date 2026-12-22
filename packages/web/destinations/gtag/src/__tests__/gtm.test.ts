import { initGTM, pushGTMEvent } from '../gtm';
import { examples } from '../dev';
import { clone, getEvent } from '@walkeros/core';
import type { GTMSettings, Env } from '../types';

describe('GTM Implementation', () => {
  const mockDataLayer: unknown[] = [];
  const mockEnv = clone(examples.env.push);
  mockEnv.window.dataLayer = mockDataLayer;

  beforeEach(() => {
    jest.clearAllMocks();
    mockDataLayer.length = 0; // Clear array
  });

  describe('initGTM', () => {
    it('should initialize GTM and push init event', () => {
      const settings: GTMSettings = { containerId: 'GTM-XXXXXXX' };

      initGTM(settings, true, mockEnv);

      expect(mockDataLayer).toHaveLength(1);
      expect(mockDataLayer[0]).toEqual({
        'gtm.start': expect.any(Number),
        event: 'gtm.js',
      });
    });

    it('should use custom dataLayer name', () => {
      const customDataLayer: unknown[] = [];
      const customEnv = clone(examples.env.push);
      // Custom dataLayer name - implementation indexes window[name].
      // Augment via Object.assign to avoid replacing the whole window typing.
      Object.assign(customEnv.window, { customDataLayer });

      const settings: GTMSettings = {
        containerId: 'GTM-XXXXXXX',
        dataLayer: 'customDataLayer',
      };

      initGTM(settings, true, customEnv);

      expect(customDataLayer).toHaveLength(1);
      expect(customDataLayer[0]).toEqual({
        'gtm.start': expect.any(Number),
        event: 'gtm.js',
      });
    });

    const falsyLoadScript: Array<[string, boolean | undefined]> = [
      ['false', false],
      ['undefined', undefined],
    ];

    it.each(falsyLoadScript)(
      'should not push the init event when loadScript is %s',
      (_label, loadScript) => {
        const settings: GTMSettings = { containerId: 'GTM-XXXXXXX' };

        initGTM(settings, loadScript, mockEnv);

        expect(mockDataLayer).toHaveLength(0);
      },
    );

    it('should leave an existing dataLayer untouched when loadScript is off', () => {
      const settings: GTMSettings = { containerId: 'GTM-XXXXXXX' };
      mockDataLayer.push({ event: 'existing' });

      initGTM(settings, false, mockEnv);

      expect(mockEnv.window.dataLayer).toBe(mockDataLayer);
      expect(mockDataLayer).toEqual([{ event: 'existing' }]);
    });

    it('should adopt the dataLayer without pushing when loadScript is off', () => {
      const customEnv = clone(examples.env.push);
      const settings: GTMSettings = {
        containerId: 'GTM-XXXXXXX',
        dataLayer: 'customDataLayer',
      };

      initGTM(settings, false, customEnv);

      expect(customEnv.window).toHaveProperty('customDataLayer', []);
    });

    it('should push the init event and load the container when loadScript is true', () => {
      const env: Env = { window: { dataLayer: mockDataLayer } };

      initGTM({ containerId: 'GTM-LOADSCRIPT' }, true, env);

      expect(mockDataLayer).toEqual([
        { 'gtm.start': expect.any(Number), event: 'gtm.js' },
      ]);
      const script = document.querySelector(
        'script[src="https://www.googletagmanager.com/gtm.js?id=GTM-LOADSCRIPT"]',
      );
      expect(script?.hasAttribute('data-walkeros-vendor')).toBe(true);
    });
  });

  describe('pushGTMEvent', () => {
    const mockEvent = getEvent('product view', {
      data: { id: 'product-1', name: 'Test Product' },
    });

    const settings: GTMSettings = { containerId: 'GTM-XXXXXXX' };

    it('should push event to dataLayer', () => {
      pushGTMEvent(mockEvent, settings, {}, {}, mockEnv);

      expect(mockDataLayer).toHaveLength(1);
      expect(mockDataLayer[0]).toEqual({
        event: 'product view',
      });
    });

    // GTM merges each pushed object or array into the previous value, so a
    // first push clears them.
    it.each<[string, unknown, unknown[]]>([
      [
        'an ecommerce object',
        { ecommerce: { items: [{ item_id: 'a' }] } },
        [
          { ecommerce: null },
          {
            event: 'product view',
            ecommerce: { items: [{ item_id: 'a' }] },
          },
        ],
      ],
      [
        'only primitives',
        { price: 99.99 },
        [{ event: 'product view', price: 99.99 }],
      ],
      [
        'no data, the whole event',
        undefined,
        [
          {
            data: null,
            context: null,
            globals: null,
            custom: null,
            user: null,
            nested: null,
            consent: null,
            source: null,
          },
          { event: mockEvent.name, ...mockEvent },
        ],
      ],
    ])(
      'clears the object and array keys before the event push: %s',
      (_, data, pushes) => {
        pushGTMEvent(mockEvent, settings, {}, data, mockEnv);

        expect(mockDataLayer).toEqual(pushes);
      },
    );

    it('should handle custom dataLayer name in environment', () => {
      const customDataLayer: unknown[] = [];
      const customEnv: Env = {
        window: {
          dataLayer: customDataLayer,
        },
      };

      pushGTMEvent(mockEvent, settings, {}, {}, customEnv);

      expect(customDataLayer).toHaveLength(1);
      expect(customDataLayer[0]).toEqual({
        event: 'product view',
      });
    });
  });
});
