import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { VENDOR_FACTS_FILE, VendorSchemas } from '@walkeros/core/dev';

/** Item 13: `<root>/vendor.json` against the vendor facts schema; no file passes. */
export async function vendorFactsProblem(
  root: string,
): Promise<string[] | undefined> {
  let text: string;
  try {
    text = await readFile(join(root, VENDOR_FACTS_FILE), 'utf8');
  } catch (error) {
    if (fieldOf(error, 'code') === 'ENOENT') return undefined;
    return [`${VENDOR_FACTS_FILE} unreadable: ${messageOf(error)}`];
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return [`${VENDOR_FACTS_FILE} is not JSON: ${messageOf(error)}`];
  }

  const result = VendorSchemas.VendorFactsSchema.safeParse(value);
  if (result.success) return undefined;
  return result.error.issues.map(
    ({ path, message }) =>
      `${VENDOR_FACTS_FILE}${path.length ? ` ${path.join('.')}` : ''}: ${message}`,
  );
}

// Duck-typed: errors thrown by node:fs fail instanceof Error under jest.
function fieldOf(error: unknown, key: 'code' | 'message'): unknown {
  return typeof error === 'object' && error !== null && key in error
    ? Reflect.get(error, key)
    : undefined;
}

function messageOf(error: unknown): string {
  return String(fieldOf(error, 'message') ?? error);
}
