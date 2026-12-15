import { StepError } from '@walkeros/core';

type Setup = { account: string; options: string };

// shortcut: another walkerOS bundle on the same page keeps its own claims; move the record into the DOM if two bundles ever share a vendor
const claims = new WeakMap<Document, Map<string, Setup>>();

/**
 * Lets one setup of `vendor` run on the page: the first claim keeps it, and
 * another `account` or other `options` (every option the vendor reads once)
 * throw `config`. The error names the accounts, never an option value.
 * Options compare as JSON, which drops functions, so setups that differ
 * only in a function option pass. Without a page (no document given or
 * global), nothing is shared, so nothing is claimed.
 */
export function claimVendorAccount(
  vendor: string,
  account: string,
  doc: Document = globalThis.document,
  options?: unknown,
): void {
  if (!doc) return;
  const page = claims.get(doc) ?? new Map<string, Setup>();
  claims.set(doc, page);
  const setup: Setup = { account, options: JSON.stringify(options ?? null) };
  const have = page.get(vendor) ?? setup;
  if (have.account !== account)
    throw new StepError(
      `${vendor} already runs on this page for ${have.account}, not ${account}`,
      { code: 'config' },
    );
  if (have.options !== setup.options)
    throw new StepError(
      `${vendor} already runs on this page for ${account} with other options`,
      { code: 'config' },
    );
  page.set(vendor, have);
}
