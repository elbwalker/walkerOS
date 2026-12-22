/**
 * An endpoint that receives a credential: https, or http to a loopback host.
 * No flag, since a JSON Schema pattern carries none, so zod and
 * `walkeros validate` agree.
 */
export const SECURE_URL =
  /^(?:https:\/\/|http:\/\/(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?(?:[/?#]|$))/;

export function isSecureUrl(url: string): boolean {
  return SECURE_URL.test(url);
}
