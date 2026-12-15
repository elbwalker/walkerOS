/** The value's SHA-256 as lowercase hex, on Web Crypto (Node and browsers). */
async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

/**
 * Google's client ID format, two numbers joined by a dot, from a walkerOS id
 * such as user.device: from the value's SHA-256 hex, hex digits 0-7 and 8-15,
 * each read as an integer, taken modulo 2147483647, plus 1. The same value
 * always gives the same ID, so another tool can repeat the conversion.
 */
export async function toGoogleClientId(value: string): Promise<string> {
  const hex = await sha256Hex(value);
  const part = (start: number) =>
    (parseInt(hex.slice(start, start + 8), 16) % 2147483647) + 1;
  return `${part(0)}.${part(8)}`;
}

/**
 * Google's numeric session ID from a walkerOS id such as user.session: the
 * first 13 hex digits of the value's SHA-256 as an integer, plus 1, so at
 * most 2^52 and a safe JavaScript integer.
 */
export async function toGoogleSessionId(value: string): Promise<number> {
  return parseInt((await sha256Hex(value)).slice(0, 13), 16) + 1;
}
