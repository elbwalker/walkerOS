import { SECURE_URL, isSecureUrl } from '..';

describe('the secure endpoint check on the main entry', () => {
  it('exports SECURE_URL and isSecureUrl without the dev entry', () => {
    expect(SECURE_URL).toBeInstanceOf(RegExp);
    expect(isSecureUrl('https://example.com/e')).toBe(true);
    expect(isSecureUrl('http://example.com/e')).toBe(false);
  });
});
