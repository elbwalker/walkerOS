import { isSignedBy } from '../verify';

const body = '{"id":1,"note":"Grüße 👋"}';
// printf %s "$body" | openssl dgst -sha256 -hmac current -binary | base64
const signature = '8nsQyungOUwAX/HolkjWr6Y2DE0P5wob8E+rTzwaEiQ=';

describe('isSignedBy', () => {
  it.each([
    ['the right secret', body, signature, ['current'], true],
    ['the second of two secrets', body, signature, ['next', 'current'], true],
    ['a changed body', body.replace('1', '2'), signature, ['current'], false],
    ['the wrong secret', body, signature, ['other'], false],
    ['an empty signature', body, '', ['current'], false],
    [
      'a signature of another length',
      body,
      `${signature}A`,
      ['current'],
      false,
    ],
  ])('%s', (_case, rawBody, sent, secrets, expected) => {
    expect(isSignedBy(rawBody, sent, secrets)).toBe(expected);
  });
});
