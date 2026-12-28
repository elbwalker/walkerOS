import { webcrypto } from 'node:crypto';
import { TextEncoder } from 'node:util';

const setSubtle = (value?: unknown) =>
  Object.defineProperty(window.crypto, 'subtle', { value, configurable: true });

/** A page without HTTPS, until the returned function is called. */
export function withoutHttps(): () => void {
  setSubtle();
  return () => setSubtle(webcrypto.subtle);
}

// What every browser has on a page with HTTPS and jsdom does not
setSubtle(webcrypto.subtle);
Object.defineProperty(window, 'TextEncoder', { value: TextEncoder });
