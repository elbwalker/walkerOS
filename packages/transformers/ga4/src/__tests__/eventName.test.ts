import { normalizeEventName } from '../eventName';

describe('normalizeEventName', () => {
  it('should convert to snake_case by default', () => {
    expect(normalizeEventName('Page View')).toBe('page_view');
    expect(normalizeEventName('Add To Cart')).toBe('add_to_cart');
  });

  it('should handle single words', () => {
    expect(normalizeEventName('purchase')).toBe('purchase');
    expect(normalizeEventName('PURCHASE')).toBe('purchase');
  });

  // GA4 accepts event names its own docs call invalid, and live properties
  // report on names carrying a space. Renaming them would break the reports,
  // audiences and conversions already built on them, so an opted-out name
  // goes out exactly as configured.
  it('should return the name untouched when snakeCase is false', () => {
    expect(normalizeEventName('Page View', false)).toBe('Page View');
    expect(normalizeEventName('checkout-login view', false)).toBe(
      'checkout-login view',
    );
  });
});
