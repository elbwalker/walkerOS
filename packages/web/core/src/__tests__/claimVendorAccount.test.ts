import { claimVendorAccount } from '../claimVendorAccount';

describe('claimVendorAccount', () => {
  // A fresh document per test: claims are remembered per document.
  const newPage = () => document.implementation.createHTMLDocument('page');
  const thrown = (claim: () => void) => {
    try {
      claim();
    } catch (error) {
      return error;
    }
  };
  const nothing = () => undefined;
  const claimed =
    (vendor: string, account: string, options?: unknown) => (page: Document) =>
      claimVendorAccount(vendor, account, page, options);
  const claimedElsewhere = (vendor: string, account: string) => () =>
    claimVendorAccount(vendor, account, newPage());

  it.each([
    ['first claim', nothing, 'a', undefined, undefined],
    ['same account again', claimed('meta', 'a'), 'a', undefined, undefined],
    [
      'same account and options again',
      claimed('meta', 'a', { id: 1 }),
      'a',
      { id: 1 },
      undefined,
    ],
    [
      'other account',
      claimed('meta', 'a'),
      'b',
      undefined,
      expect.objectContaining({
        code: 'config',
        message: 'meta already runs on this page for a, not b',
      }),
    ],
    [
      'same account with other options',
      claimed('meta', 'a', { id: 1 }),
      'a',
      { id: 2 },
      expect.objectContaining({
        code: 'config',
        message: 'meta already runs on this page for a with other options',
      }),
    ],
    [
      'same account, options only on the first claim',
      claimed('meta', 'a', { id: 1 }),
      'a',
      undefined,
      expect.objectContaining({
        code: 'config',
        message: 'meta already runs on this page for a with other options',
      }),
    ],
    [
      'other vendor key, other account',
      claimed('tiktok', 'a'),
      'b',
      undefined,
      undefined,
    ],
    [
      'same vendor on another document',
      claimedElsewhere('meta', 'a'),
      'b',
      undefined,
      undefined,
    ],
  ])('%s', (_, before, account, options, expected) => {
    const page = newPage();
    before(page);

    expect(
      thrown(() => claimVendorAccount('meta', account, page, options)),
    ).toEqual(expected);
  });

  it.each([
    ['another account', 'b'],
    ['the same account with other options', 'a'],
  ])('names no option value for %s', (_, account) => {
    const page = newPage();
    claimVendorAccount('meta', 'a', page, { nonce: 'first-secret' });

    expect(
      thrown(() =>
        claimVendorAccount('meta', account, page, { nonce: 'second-secret' }),
      ),
    ).toEqual(
      expect.objectContaining({
        code: 'config',
        message: expect.not.stringMatching(/secret|nonce/),
      }),
    );
  });

  it('claims follow call order: the first account keeps the page', () => {
    const page = newPage();
    claimVendorAccount('meta', 'a', page);

    expect(() => claimVendorAccount('meta', 'b', page)).toThrow(
      'meta already runs on this page for a, not b',
    );
    expect(() => claimVendorAccount('meta', 'a', page)).not.toThrow();
    expect(() => claimVendorAccount('meta', 'c', page)).toThrow(
      'meta already runs on this page for a, not c',
    );
  });

  it('claims on the global document without one', () => {
    claimVendorAccount('global-vendor', 'a', document);

    expect(() => claimVendorAccount('global-vendor', 'b')).toThrow(
      'global-vendor already runs on this page for a, not b',
    );
  });
});
