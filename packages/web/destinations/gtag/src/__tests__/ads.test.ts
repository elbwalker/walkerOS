import { initAds, pushAdsEvent } from '../ads';
import { examples } from '../dev';
import { clone, createMockLogger, getEvent } from '@walkeros/core';
import type { AdsSettings } from '../types';

describe('Google Ads Implementation', () => {
  const mockGtag = jest.fn();
  const mockEnv = clone(examples.env.push);
  mockEnv.window.gtag = mockGtag;

  // Create a mock logger that actually throws
  const createThrowingLogger = () => {
    const logger = createMockLogger();
    logger.throw = jest.fn((message: string | Error): never => {
      const msg = message instanceof Error ? message.message : message;
      throw new Error(msg);
    });
    return logger;
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('initAds', () => {
    it('should throw error if no conversionId', () => {
      const settings: AdsSettings = { conversionId: '' };
      const logger = createThrowingLogger();

      expect(() => initAds(settings, undefined, mockEnv, logger)).toThrow(
        'Config settings ads.conversionId missing',
      );
    });

    it('should initialize Ads with basic settings', () => {
      const settings: AdsSettings = { conversionId: 'AW-XXXXXXXXX' };

      initAds(settings, true, mockEnv, createMockLogger());

      expect(mockGtag).toHaveBeenCalledWith('js', expect.any(Date));
      expect(mockGtag).toHaveBeenCalledWith('config', 'AW-XXXXXXXXX');
    });

    // Mirrors the GA4 case: a second `js` after an external tag manager has
    // bootstrapped gtag asserts a false, later initialisation time.
    it('does NOT send js when gtag was initialised elsewhere', () => {
      const settings: AdsSettings = { conversionId: 'AW-XXXXXXXXX' };

      initAds(settings, true, mockEnv, createMockLogger(), true);

      expect(mockGtag).not.toHaveBeenCalledWith('js', expect.anything());
      expect(mockGtag).toHaveBeenCalledWith('config', 'AW-XXXXXXXXX');
    });

    it('writes no currency into the settings', () => {
      const settings: AdsSettings = { conversionId: 'AW-XXXXXXXXX' };

      initAds(settings, true, mockEnv, createMockLogger());

      expect(settings).toEqual({ conversionId: 'AW-XXXXXXXXX' });
    });

    it('should still initialize gtag when loadScript is false', () => {
      const settings: AdsSettings = { conversionId: 'AW-XXXXXXXXX' };

      initAds(settings, false, mockEnv, createMockLogger());

      expect(mockGtag).toHaveBeenCalledWith('js', expect.any(Date));
      expect(mockGtag).toHaveBeenCalledWith('config', 'AW-XXXXXXXXX');
    });

    it('should pass allow_enhanced_conversions when enhancedConversions is configured', () => {
      const settings: AdsSettings = {
        conversionId: 'AW-XXXXXXXXX',
        enhancedConversions: { email: 'user.email' },
      };

      initAds(settings, false, mockEnv, createMockLogger());

      expect(mockGtag).toHaveBeenCalledWith('config', 'AW-XXXXXXXXX', {
        allow_enhanced_conversions: true,
      });
    });

    it('should not pass allow_enhanced_conversions when enhancedConversions is not configured', () => {
      const settings: AdsSettings = { conversionId: 'AW-XXXXXXXXX' };

      initAds(settings, false, mockEnv, createMockLogger());

      expect(mockGtag).toHaveBeenCalledWith('config', 'AW-XXXXXXXXX');
    });
  });

  describe('pushAdsEvent', () => {
    const mockEvent = getEvent('order complete', {
      id: 'ev-1',
      data: { id: 'order-123', value: 99.99 },
    });

    const settings: AdsSettings = {
      conversionId: 'AW-XXXXXXXXX',
      currency: 'EUR',
    };
    const report = jest.fn();

    it('sends the label, the event id as transaction_id and the set currency', () => {
      pushAdsEvent(mockEvent, settings, 'PURCHASE', {}, mockEnv, report);

      expect(mockGtag).toHaveBeenCalledWith('event', 'conversion', {
        send_to: 'AW-XXXXXXXXX/PURCHASE',
        transaction_id: 'ev-1',
        currency: 'EUR',
      });
    });

    it('lets the mapped data replace transaction_id and currency', () => {
      pushAdsEvent(
        mockEvent,
        settings,
        'PURCHASE',
        { value: 99.99, transaction_id: 'order-123', currency: 'USD' },
        mockEnv,
        report,
      );

      expect(mockGtag).toHaveBeenCalledWith('event', 'conversion', {
        send_to: 'AW-XXXXXXXXX/PURCHASE',
        transaction_id: 'order-123',
        currency: 'USD',
        value: 99.99,
      });
    });

    it('should handle non-object data gracefully', () => {
      pushAdsEvent(
        mockEvent,
        { conversionId: 'AW-XXXXXXXXX' },
        'PURCHASE',
        'invalid-data',
        mockEnv,
        report,
      );

      expect(mockGtag).toHaveBeenCalledWith('event', 'conversion', {
        send_to: 'AW-XXXXXXXXX/PURCHASE',
        transaction_id: 'ev-1',
      });
      expect(report).not.toHaveBeenCalled();
    });

    it('should call gtag set user_data before conversion when userData is provided', () => {
      const userData = {
        email: 'user@example.com',
        phone_number: '+1234567890',
        address: { city: 'Hamburg', country: 'DE' },
      };

      pushAdsEvent(
        mockEvent,
        settings,
        'PURCHASE',
        {},
        mockEnv,
        report,
        userData,
      );

      expect(mockGtag).toHaveBeenNthCalledWith(1, 'set', { user_data: null });
      expect(mockGtag).toHaveBeenNthCalledWith(2, 'set', 'user_data', userData);
      expect(mockGtag).toHaveBeenNthCalledWith(3, 'event', 'conversion', {
        send_to: 'AW-XXXXXXXXX/PURCHASE',
        transaction_id: 'ev-1',
        currency: 'EUR',
      });
    });

    it('should not call gtag set user_data when userData is undefined', () => {
      pushAdsEvent(mockEvent, settings, 'PURCHASE', {}, mockEnv, report);

      expect(mockGtag).not.toHaveBeenCalledWith('set', expect.anything());
      expect(mockGtag).not.toHaveBeenCalledWith(
        'set',
        'user_data',
        expect.any(Object),
      );
    });
  });
});
