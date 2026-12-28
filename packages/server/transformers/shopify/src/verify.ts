import { createHmac, timingSafeEqual } from 'node:crypto';

/** Whether one of the secrets made Shopify's signature of this exact text. */
export function isSignedBy(
  rawBody: string,
  signature: string,
  secrets: string[],
): boolean {
  const sent = Buffer.from(signature);
  return secrets.some((secret) => {
    const own = Buffer.from(
      createHmac('sha256', secret).update(rawBody).digest('base64'),
    );
    return own.length === sent.length && timingSafeEqual(own, sent);
  });
}
