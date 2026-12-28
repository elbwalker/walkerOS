import { destinationGtag, resetConsentState } from '../index';
import { examples } from '../dev';
import type { Settings, Rule, Env } from '../types';
import { type Collector } from '@walkeros/core';
import {
  clone,
  createEvent,
  createMockContext,
  createMockLogger,
  getEvent,
} from '@walkeros/core';

// Mock all tool implementations
// The init helpers and pushAdsEvent answer the results of their calls.
jest.mock('../ga4', () => ({
  initGA4: jest.fn(() => []),
  pushGA4Event: jest.fn(),
}));

jest.mock('../ads', () => ({
  initAds: jest.fn(() => []),
  pushAdsEvent: jest.fn(() => []),
  resolveUserData: jest.fn(),
}));

jest.mock('../gtm', () => ({
  initGTM: jest.fn(() => []),
  pushGTMEvent: jest.fn(),
}));

import { startFlow } from '@walkeros/collector';
import { initGA4, pushGA4Event } from '../ga4';
import { initAds, pushAdsEvent, resolveUserData } from '../ads';
import { initGTM, pushGTMEvent } from '../gtm';

describe('Unified Gtag Destination', () => {
  const mockEnv = examples.env.push;
  const mockCollector = {} as Collector.Instance;
  const contextId = 'gtag';

  // Create a mock logger that actually throws
  const createThrowingLogger = () => {
    const logger = createMockLogger();
    logger.throw = jest.fn((message: string | Error): never => {
      const msg = message instanceof Error ? message.message : message;
      throw new Error(msg);
    });
    return logger;
  };
  const mockLogger = createThrowingLogger();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('destinationGtag', () => {
    it('should have correct type', () => {
      expect(destinationGtag.type).toBe('google-gtag');
    });

    it('should have empty default config', () => {
      expect(destinationGtag.config).toEqual({ settings: {} });
    });

    it('should not have default environment', () => {
      expect(destinationGtag.env).toBeUndefined();
    });
  });

  describe('init', () => {
    it('should throw when no tools are configured', async () => {
      const config = { settings: {} };

      await expect(
        destinationGtag.init!({
          id: contextId,
          config,
          env: mockEnv,
          collector: mockCollector,
          logger: mockLogger,
        }),
      ).rejects.toMatchObject({
        code: 'config',
        message:
          'Config settings ga4.measurementId, ads.conversionId, floodlight.advertiserId or gtm.containerId missing',
      });
    });

    it('should initialize GA4 only', async () => {
      const settings: Settings = {
        ga4: { measurementId: 'G-XXXXXXXXXX' },
      };
      const config = { settings, loadScript: true };

      const result = await destinationGtag.init!({
        id: contextId,
        config,
        env: mockEnv,
        collector: mockCollector,
        logger: mockLogger,
      });

      expect(result).toBe(config);
      expect(initGA4).toHaveBeenCalledWith(
        settings.ga4,
        true,
        mockEnv,
        mockLogger,
        true,
        undefined,
      );
      expect(initAds).not.toHaveBeenCalled();
      expect(initGTM).not.toHaveBeenCalled();
    });

    it('should initialize Google Ads only', async () => {
      const settings: Settings = {
        ads: { conversionId: 'AW-XXXXXXXXX' },
      };
      const config = { settings, loadScript: true };

      const result = await destinationGtag.init!({
        id: contextId,
        config,
        env: mockEnv,
        collector: mockCollector,
        logger: mockLogger,
      });

      expect(result).toBe(config);
      expect(initAds).toHaveBeenCalledWith(
        settings.ads,
        true,
        mockEnv,
        mockLogger,
        true,
        undefined,
      );
      expect(initGA4).not.toHaveBeenCalled();
      expect(initGTM).not.toHaveBeenCalled();
    });

    it('should initialize GTM only', async () => {
      const settings: Settings = {
        gtm: { containerId: 'GTM-XXXXXXX' },
      };
      const config = { settings, loadScript: true };

      const result = await destinationGtag.init!({
        id: contextId,
        config,
        env: mockEnv,
        collector: mockCollector,
        logger: mockLogger,
      });

      expect(result).toBe(config);
      expect(initGTM).toHaveBeenCalledWith(
        settings.gtm,
        true,
        mockEnv,
        mockLogger,
        undefined,
      );
      expect(initGA4).not.toHaveBeenCalled();
      expect(initAds).not.toHaveBeenCalled();
    });

    it('should initialize all tools when configured', async () => {
      const settings: Settings = {
        ga4: { measurementId: 'G-XXXXXXXXXX' },
        ads: { conversionId: 'AW-XXXXXXXXX' },
        gtm: { containerId: 'GTM-XXXXXXX' },
      };
      const config = { settings, loadScript: true };

      const result = await destinationGtag.init!({
        id: contextId,
        config,
        env: mockEnv,
        collector: mockCollector,
        logger: mockLogger,
      });

      expect(result).toBe(config);
      expect(initGA4).toHaveBeenCalledWith(
        settings.ga4,
        true,
        mockEnv,
        mockLogger,
        true,
        undefined,
      );
      expect(initAds).toHaveBeenCalledWith(
        settings.ads,
        true,
        mockEnv,
        mockLogger,
        true,
        undefined,
      );
      expect(initGTM).toHaveBeenCalledWith(
        settings.gtm,
        true,
        mockEnv,
        mockLogger,
        undefined,
      );
    });

    it('should pass loadScript parameter correctly', async () => {
      const settings: Settings = {
        ga4: { measurementId: 'G-XXXXXXXXXX' },
      };
      const config = { settings, loadScript: false };

      await destinationGtag.init!({
        id: contextId,
        config,
        env: mockEnv,
        collector: mockCollector,
        logger: mockLogger,
      });

      expect(initGA4).toHaveBeenCalledWith(
        settings.ga4,
        false,
        mockEnv,
        mockLogger,
        true,
        undefined,
      );
    });
  });

  describe('push', () => {
    const mockEvent = getEvent('product view', {
      data: { id: 'product-1', name: 'Test Product' },
    });

    const mockData = { custom_param: 'custom_value' };
    // The collector hands data over only when a data mapping is set.
    const dataMapping = { map: { custom_param: { value: 'custom_value' } } };

    it('should push to GA4 when configured', async () => {
      const settings: Settings = {
        ga4: { measurementId: 'G-XXXXXXXXXX' },
      };
      const config = { settings, data: dataMapping };
      const mapping: Rule = { settings: { ga4: {} } };

      await destinationGtag.push(
        mockEvent,
        createMockContext({
          config,
          rule: mapping,
          data: mockData,
          env: mockEnv,
          logger: mockLogger,
          id: 'test',
        }),
      );

      expect(pushGA4Event).toHaveBeenCalledWith(
        mockEvent,
        settings.ga4,
        mockData,
        mockEnv,
        mockLogger,
        expect.any(Function),
      );
    });

    it('should push to Google Ads for a rule with ads.label', async () => {
      const settings: Settings = {
        ads: { conversionId: 'AW-XXXXXXXXX' },
      };
      const config = { settings, data: dataMapping };
      const mapping = {
        settings: { ads: { label: 'PURCHASE_CONVERSION' } },
      };

      await destinationGtag.push(
        mockEvent,
        createMockContext({
          config,
          rule: mapping,
          data: mockData,
          env: mockEnv,
          logger: mockLogger,
          id: 'test',
        }),
      );

      expect(pushAdsEvent).toHaveBeenCalledWith(
        mockEvent,
        settings.ads,
        'PURCHASE_CONVERSION',
        mockData,
        mockEnv,
        expect.any(Function),
        undefined,
        undefined,
      );
    });

    it('should resolve and pass userData when enhancedConversions is configured', async () => {
      const mockUserData = { email: 'user@example.com' };
      (resolveUserData as jest.Mock).mockResolvedValue(mockUserData);

      const settings: Settings = {
        ads: {
          conversionId: 'AW-XXXXXXXXX',
          enhancedConversions: { email: 'user.email' },
        },
      };
      const config = { settings, data: dataMapping };
      const mapping = {
        settings: { ads: { label: 'PURCHASE_CONVERSION' } },
      };

      await destinationGtag.push(
        mockEvent,
        createMockContext({
          config,
          rule: mapping,
          data: mockData,
          env: mockEnv,
          logger: mockLogger,
          id: 'test',
        }),
      );

      expect(resolveUserData).toHaveBeenCalledWith(
        mockEvent,
        settings.ads,
        expect.any(Object),
      );
      expect(pushAdsEvent).toHaveBeenCalledWith(
        mockEvent,
        settings.ads,
        'PURCHASE_CONVERSION',
        mockData,
        mockEnv,
        expect.any(Function),
        mockUserData,
        undefined,
      );
    });

    it('should not resolve userData when enhancedConversions is not configured', async () => {
      const settings: Settings = {
        ads: { conversionId: 'AW-XXXXXXXXX' },
      };
      const config = { settings, data: dataMapping };
      const mapping = {
        settings: { ads: { label: 'PURCHASE_CONVERSION' } },
      };

      await destinationGtag.push(
        mockEvent,
        createMockContext({
          config,
          rule: mapping,
          data: mockData,
          env: mockEnv,
          logger: mockLogger,
          id: 'test',
        }),
      );

      expect(resolveUserData).not.toHaveBeenCalled();
      expect(pushAdsEvent).toHaveBeenCalledWith(
        mockEvent,
        settings.ads,
        'PURCHASE_CONVERSION',
        mockData,
        mockEnv,
        expect.any(Function),
        undefined,
        undefined,
      );
    });

    it('should not push to Google Ads for a rule with a name but no ads.label', async () => {
      const settings: Settings = {
        ads: { conversionId: 'AW-XXXXXXXXX' },
      };
      const config = { settings };
      const mapping = { name: 'view_item', settings: { ads: {} } };

      await destinationGtag.push(
        mockEvent,
        createMockContext({
          config,
          rule: mapping,
          data: mockData,
          env: mockEnv,
          logger: mockLogger,
          id: 'test',
        }),
      );

      expect(pushAdsEvent).not.toHaveBeenCalled();
    });

    it('should push to GTM when configured', async () => {
      const settings: Settings = {
        gtm: { containerId: 'GTM-XXXXXXX' },
      };
      const config = { settings, data: dataMapping };
      const mapping = { settings: { gtm: {} } };

      await destinationGtag.push(
        mockEvent,
        createMockContext({
          config,
          rule: mapping,
          data: mockData,
          env: mockEnv,
          logger: mockLogger,
          id: 'test',
        }),
      );

      expect(pushGTMEvent).toHaveBeenCalledWith(
        mockEvent,
        settings.gtm,
        mapping.settings.gtm,
        mockData,
        mockEnv,
        mockLogger,
      );
    });

    // No data mapping anywhere: pushGTMEvent gets the event as its data.
    it('should pass the event to GTM when nothing is mapped', async () => {
      const settings: Settings = {
        gtm: { containerId: 'GTM-XXXXXXX' },
      };
      const config = { settings };

      await destinationGtag.push(
        mockEvent,
        createMockContext({
          config,
          env: mockEnv,
          logger: mockLogger,
          id: 'test',
        }),
      );

      expect(pushGTMEvent).toHaveBeenCalledWith(
        mockEvent,
        settings.gtm,
        undefined,
        mockEvent,
        mockEnv,
        mockLogger,
      );
    });

    it('should map GTM data from settings.gtm.data alone', async () => {
      const settings: Settings = {
        gtm: { containerId: 'GTM-XXXXXXX', data: { map: { id: 'data.id' } } },
      };
      const config = { settings };

      await destinationGtag.push(
        mockEvent,
        createMockContext({
          config,
          env: mockEnv,
          logger: mockLogger,
          id: 'test',
        }),
      );

      expect(pushGTMEvent).toHaveBeenCalledWith(
        mockEvent,
        settings.gtm,
        undefined,
        { id: mockEvent.data.id },
        mockEnv,
        mockLogger,
      );
    });

    it('should push to all tools when configured', async () => {
      const settings: Settings = {
        ga4: { measurementId: 'G-XXXXXXXXXX' },
        ads: { conversionId: 'AW-XXXXXXXXX' },
        gtm: { containerId: 'GTM-XXXXXXX' },
      };
      const config = { settings, data: dataMapping };
      const mapping = {
        name: 'PURCHASE_CONVERSION',
        settings: {
          ga4: {},
          ads: { label: 'PURCHASE_CONVERSION' },
          gtm: {},
        },
      };

      await destinationGtag.push(
        mockEvent,
        createMockContext({
          config,
          rule: mapping,
          data: mockData,
          env: mockEnv,
          logger: mockLogger,
          id: 'test',
        }),
      );

      expect(pushGA4Event).toHaveBeenCalledWith(
        mockEvent,
        settings.ga4,
        mockData,
        mockEnv,
        mockLogger,
        expect.any(Function),
      );
      expect(pushAdsEvent).toHaveBeenCalledWith(
        mockEvent,
        settings.ads,
        'PURCHASE_CONVERSION',
        mockData,
        mockEnv,
        expect.any(Function),
        undefined,
        undefined,
      );
      expect(pushGTMEvent).toHaveBeenCalledWith(
        mockEvent,
        settings.gtm,
        mapping.settings.gtm,
        mockData,
        mockEnv,
        mockLogger,
      );
    });

    it('should handle empty mapping gracefully', async () => {
      const settings: Settings = {
        ga4: { measurementId: 'G-XXXXXXXXXX' },
      };
      const config = { settings };

      await expect(
        destinationGtag.push(
          mockEvent,
          createMockContext({
            config,
            rule: {},
            data: mockData,
            env: mockEnv,
            logger: mockLogger,
          }),
        ),
      ).resolves.not.toThrow();
    });

    it('should handle undefined mapping settings', async () => {
      const settings: Settings = {
        ga4: { measurementId: 'G-XXXXXXXXXX' },
      };
      const config = { settings, data: dataMapping };
      const mapping = {};

      await destinationGtag.push(
        mockEvent,
        createMockContext({
          config,
          rule: mapping,
          data: mockData,
          env: mockEnv,
          logger: mockLogger,
          id: 'test',
        }),
      );

      expect(pushGA4Event).toHaveBeenCalledWith(
        mockEvent,
        settings.ga4,
        mockData,
        mockEnv,
        mockLogger,
        expect.any(Function),
      );
    });
  });

  describe('Consent Mode', () => {
    const mockGtag = jest.fn();
    let mockEnvWithGtag: any;
    const mockCollector = {} as Collector.Instance;

    beforeEach(() => {
      jest.clearAllMocks();
      resetConsentState();
      mockEnvWithGtag = clone(examples.env.push);
      mockEnvWithGtag.window.gtag = mockGtag;
    });

    describe('Disabled consent mode (como: false)', () => {
      it('should not call gtag consent when como is false', () => {
        // Set up destination with disabled consent mode
        const destination = { ...destinationGtag };
        destination.config = { settings: { como: false } };
        destination.env = mockEnvWithGtag;

        // Call walker consent command
        destination.on?.('consent', {
          collector: mockCollector,
          id: contextId,
          config: destination.config,
          data: { marketing: true, analytics: false },
          env: mockEnvWithGtag,
          logger: mockLogger,
        });

        // Call a regular event
        const event = createEvent({
          name: 'button click',
          data: { id: 'test-btn' },
        });
        destination.push(
          event,
          createMockContext({
            config: destination.config,
            data: {},
            env: mockEnvWithGtag,
            logger: mockLogger,
          }),
        );

        // Verify no gtag consent calls were made
        expect(mockGtag).not.toHaveBeenCalledWith(
          'consent',
          expect.any(String),
          expect.any(Object),
        );
      });
    });

    describe('Denied consent', () => {
      it('should call gtag consent default with denied values', async () => {
        // Set up destination with default consent mode
        const destination = { ...destinationGtag };
        destination.config = {
          settings: { como: true, ga4: { measurementId: 'G-TEST123' } },
        };
        destination.env = mockEnvWithGtag;

        // Call walker consent command with denied consent
        destination.on?.('consent', {
          id: contextId,
          collector: mockCollector,
          config: destination.config,
          data: { marketing: false, analytics: false },
          env: mockEnvWithGtag,
          logger: mockLogger,
        });

        // Verify gtag consent default was called with all denied values first
        expect(mockGtag).toHaveBeenCalledWith('consent', 'default', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'denied',
        });

        // Verify gtag consent update was called with actual denied values
        expect(mockGtag).toHaveBeenCalledWith('consent', 'update', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'denied',
        });

        // Call a regular event
        const event = getEvent('page view', { data: { title: 'Test Page' } });
        await destination.push(
          event,
          createMockContext({
            config: destination.config,
            data: {},
            env: mockEnvWithGtag,
            logger: mockLogger,
          }),
        );

        // Verify regular event processing still works
        expect(pushGA4Event).toHaveBeenCalled();
      });

      it('should call gtag consent update on subsequent consent changes', async () => {
        // Set up destination with default consent mode
        const destination = { ...destinationGtag };
        destination.config = {
          settings: { como: true, ga4: { measurementId: 'G-TEST123' } },
        };
        destination.env = mockEnvWithGtag;

        // First consent call (should use 'default' then 'update')
        await destination.on?.('consent', {
          id: contextId,
          collector: mockCollector,
          config: destination.config,
          data: { marketing: false, analytics: false },
          env: mockEnvWithGtag,
          logger: mockLogger,
        });

        expect(mockGtag).toHaveBeenCalledWith('consent', 'default', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'denied',
        });

        expect(mockGtag).toHaveBeenCalledWith('consent', 'update', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'denied',
        });

        // Clear mock calls to focus on second call
        mockGtag.mockClear();

        // Second consent call (should only use 'update')
        await destination.on?.('consent', {
          id: contextId,
          collector: mockCollector,
          config: destination.config,
          data: { marketing: false, analytics: true },
          env: mockEnvWithGtag,
          logger: mockLogger,
        });

        // Should NOT call default again
        expect(mockGtag).not.toHaveBeenCalledWith(
          'consent',
          'default',
          expect.any(Object),
        );

        // Should call update with new values
        expect(mockGtag).toHaveBeenCalledWith('consent', 'update', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'granted',
        });
      });
    });

    describe('Granted consent', () => {
      it('should call gtag consent default with granted values', async () => {
        // Set up destination with default consent mode
        const destination = { ...destinationGtag };
        destination.config = {
          settings: { como: true, ga4: { measurementId: 'G-TEST123' } },
        };
        destination.env = mockEnvWithGtag;

        // Call walker consent command with granted consent
        destination.on?.('consent', {
          id: contextId,
          collector: mockCollector,
          config: destination.config,
          data: { marketing: true, analytics: true },
          env: mockEnvWithGtag,
          logger: mockLogger,
        });

        // Verify gtag consent default was called with all denied values first
        expect(mockGtag).toHaveBeenCalledWith('consent', 'default', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'denied',
        });

        // Verify gtag consent update was called with actual granted values
        expect(mockGtag).toHaveBeenCalledWith('consent', 'update', {
          ad_storage: 'granted',
          ad_user_data: 'granted',
          ad_personalization: 'granted',
          analytics_storage: 'granted',
        });

        // Call a regular event
        const event = getEvent('order complete', { data: { value: 99.99 } });
        await destination.push(
          event,
          createMockContext({
            config: destination.config,
            data: {},
            env: mockEnvWithGtag,
            logger: mockLogger,
          }),
        );

        // Verify regular event processing still works
        expect(pushGA4Event).toHaveBeenCalled();
      });

      it('does not grant analytics_storage from functional under the default mapping', async () => {
        const destination = { ...destinationGtag };
        destination.config = {
          settings: { como: true, ga4: { measurementId: 'G-TEST123' } },
        };
        destination.env = mockEnvWithGtag;

        await destination.on?.('consent', {
          id: contextId,
          collector: mockCollector,
          config: destination.config,
          data: { marketing: false, functional: true, analytics: false },
          env: mockEnvWithGtag,
          logger: mockLogger,
        });

        expect(mockGtag).toHaveBeenCalledWith('consent', 'update', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'denied',
        });
      });

      it('decides a parameter mapped from two groups from the whole state', async () => {
        const destination = { ...destinationGtag };
        destination.config = {
          settings: {
            como: {
              analytics: 'analytics_storage',
              functional: 'analytics_storage',
            },
            ga4: { measurementId: 'G-TEST123' },
          },
        };
        destination.env = mockEnvWithGtag;
        const { collector } = await startFlow({ run: false });
        await collector.command('consent', { analytics: true });

        // The command changes only functional; analytics was granted before,
        // so the whole state grants the parameter
        await destination.on?.('consent', {
          id: contextId,
          collector,
          config: destination.config,
          data: { functional: true },
          env: mockEnvWithGtag,
          logger: mockLogger,
        });

        expect(mockGtag).toHaveBeenCalledWith('consent', 'update', {
          analytics_storage: 'granted',
        });
      });

      it('should handle custom consent mapping', () => {
        // Set up destination with custom consent mapping
        const destination = { ...destinationGtag };
        destination.config = {
          settings: {
            como: {
              marketing: ['ad_storage', 'ad_personalization'],
              analytics: ['analytics_storage'],
            },
            ga4: { measurementId: 'G-TEST123' },
          },
        };
        destination.env = mockEnvWithGtag;

        // Call walker consent command
        destination.on?.('consent', {
          id: contextId,
          collector: mockCollector,
          config: destination.config,
          data: { marketing: true, analytics: false },
          env: mockEnvWithGtag,
          logger: mockLogger,
        });

        // The default denies Google's four parameters, ad_user_data unmapped
        expect(mockGtag).toHaveBeenCalledWith('consent', 'default', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'denied',
        });

        // Verify custom mapping was used in update call
        expect(mockGtag).toHaveBeenCalledWith('consent', 'update', {
          ad_storage: 'granted',
          ad_personalization: 'granted',
          analytics_storage: 'denied',
        });
      });

      it('should handle partial consent gracefully', () => {
        // Set up destination with default consent mode
        const destination = { ...destinationGtag };
        destination.config = {
          settings: { como: true, ga4: { measurementId: 'G-TEST123' } },
        };
        destination.env = mockEnvWithGtag;

        // Call walker consent command with only marketing consent
        destination.on?.('consent', {
          id: contextId,
          collector: mockCollector,
          config: destination.config,
          data: { marketing: true },
          env: mockEnvWithGtag,
          logger: mockLogger,
        });

        // Verify default consent was called with all denied values first
        expect(mockGtag).toHaveBeenCalledWith('consent', 'default', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'denied',
        });

        // Verify only marketing-related consent was updated
        expect(mockGtag).toHaveBeenCalledWith('consent', 'update', {
          ad_storage: 'granted',
          ad_user_data: 'granted',
          ad_personalization: 'granted',
        });
      });

      it('should ignore unknown consent groups but still set default', () => {
        // Set up destination with default consent mode
        const destination = { ...destinationGtag };
        destination.config = {
          settings: { como: true, ga4: { measurementId: 'G-TEST123' } },
        };
        destination.env = mockEnvWithGtag;

        // Call walker consent command with unknown consent group
        destination.on?.('consent', {
          id: contextId,
          collector: mockCollector,
          config: destination.config,
          data: { unknown_group: true },
          env: mockEnvWithGtag,
          logger: mockLogger,
        });

        // Verify default consent was called (because mapping has known parameters)
        expect(mockGtag).toHaveBeenCalledWith('consent', 'default', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'denied',
        });

        // Verify no update call was made since no known groups were provided
        expect(mockGtag).not.toHaveBeenCalledWith(
          'consent',
          'update',
          expect.any(Object),
        );
      });

      it('denies the four parameters and updates none with an empty mapping', () => {
        // Set up destination with empty consent mapping
        const destination = { ...destinationGtag };
        destination.config = {
          settings: {
            como: {}, // Empty mapping
            ga4: { measurementId: 'G-TEST123' },
          },
        };
        destination.env = mockEnvWithGtag;

        // Call walker consent command
        destination.on?.('consent', {
          id: contextId,
          collector: mockCollector,
          config: destination.config,
          data: { marketing: true },
          env: mockEnvWithGtag,
          logger: mockLogger,
        });

        expect(mockGtag).toHaveBeenCalledWith('consent', 'default', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'denied',
        });
        expect(mockGtag).not.toHaveBeenCalledWith(
          'consent',
          'update',
          expect.any(Object),
        );
      });
    });
  });

  describe('Consent default ordering', () => {
    let orderEnv: Env;
    let gtag: jest.Mock;

    beforeEach(() => {
      jest.clearAllMocks();
      resetConsentState();
      gtag = jest.fn();
      // examples.env.init is typed `Env | undefined`; clone the non-optional
      // push env and install our own gtag mock so `orderEnv` stays `Env` with
      // no cast. initializeGtag() leaves an existing gtag untouched.
      orderEnv = clone(examples.env.push);
      orderEnv.window.gtag = gtag;
    });

    it('emits consent default (denied) before tool init when config.consent is set', async () => {
      const calls: string[] = [];
      gtag.mockImplementation((...args: unknown[]) => {
        if (args[0] === 'consent' && args[1] === 'default')
          calls.push('default');
      });
      (initGA4 as jest.Mock).mockImplementation(() => {
        calls.push('initGA4');
        return [];
      });

      const config = {
        consent: { marketing: true },
        settings: { ga4: { measurementId: 'G-X' } },
      };

      await destinationGtag.init!({
        id: contextId,
        config,
        env: orderEnv,
        collector: mockCollector,
        logger: createThrowingLogger(),
      });

      expect(calls).toEqual(['default', 'initGA4']);
      expect(gtag).toHaveBeenCalledWith('consent', 'default', {
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        analytics_storage: 'denied',
      });
    });

    it('sends the denied default again after an init whose default call failed', async () => {
      let fail = true;
      gtag.mockImplementation((...args: unknown[]) => {
        if (fail && args[0] === 'consent' && args[1] === 'default') {
          fail = false;
          throw new Error('gtag wrapper failed');
        }
      });
      const config = {
        consent: { marketing: true },
        settings: { ga4: { measurementId: 'G-X' } },
      };
      const context = {
        id: contextId,
        config,
        env: orderEnv,
        collector: mockCollector,
        logger: createThrowingLogger(),
      };

      await expect(destinationGtag.init!(context)).rejects.toMatchObject({
        code: 'vendor-not-ready',
      });
      gtag.mockClear();
      await destinationGtag.init!(context);

      expect(gtag.mock.calls[0]).toEqual([
        'consent',
        'default',
        expect.objectContaining({ ad_storage: 'denied' }),
      ]);
    });

    it('does NOT emit a default when there is no consent signal', async () => {
      const config = { settings: { ga4: { measurementId: 'G-X' } } };

      await destinationGtag.init!({
        id: contextId,
        config,
        env: orderEnv,
        collector: mockCollector,
        logger: createThrowingLogger(),
      });

      expect(gtag).not.toHaveBeenCalledWith(
        'consent',
        'default',
        expect.anything(),
      );
    });

    it('adds wait_for_update in advanced mode', async () => {
      const config = {
        settings: { como_advanced: true, ga4: { measurementId: 'G-X' } },
      };

      await destinationGtag.init!({
        id: contextId,
        config,
        env: orderEnv,
        collector: mockCollector,
        logger: createThrowingLogger(),
      });

      expect(gtag).toHaveBeenCalledWith(
        'consent',
        'default',
        expect.objectContaining({ wait_for_update: 500, ad_storage: 'denied' }),
      );
    });

    it('does NOT emit a default when como_advanced is false and no config.consent', async () => {
      const config = {
        settings: { como_advanced: false, ga4: { measurementId: 'G-X' } },
      };

      await destinationGtag.init!({
        id: contextId,
        config,
        env: orderEnv,
        collector: mockCollector,
        logger: createThrowingLogger(),
      });

      expect(gtag).not.toHaveBeenCalledWith(
        'consent',
        'default',
        expect.anything(),
      );
    });

    it('denies the four parameters by default under a custom como mapping', async () => {
      const config = {
        consent: { marketing: true },
        settings: {
          como: { marketing: 'ad_storage' },
          ga4: { measurementId: 'G-X' },
        },
      };

      await destinationGtag.init!({
        id: contextId,
        config,
        env: orderEnv,
        collector: mockCollector,
        logger: createThrowingLogger(),
      });

      expect(gtag).toHaveBeenCalledWith('consent', 'default', {
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        analytics_storage: 'denied',
      });
    });
  });
});
