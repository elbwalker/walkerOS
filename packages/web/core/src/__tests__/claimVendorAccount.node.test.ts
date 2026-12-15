/**
 * @jest-environment node
 */
import { claimVendorAccount } from '../claimVendorAccount';

describe('claimVendorAccount without a page', () => {
  it('claims nothing when there is no document anywhere', () => {
    claimVendorAccount('meta', 'a');

    expect(() => claimVendorAccount('meta', 'b')).not.toThrow();
  });
});
