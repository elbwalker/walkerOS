import { SECURE_URL, SecureUrlSchema, isSecureUrl, zodToSchema } from '..';

describe('the secure endpoint definition', () => {
  it.each<[string, boolean]>([
    ['https://graph.facebook.com/v22.0/', true],
    ['http://localhost:8080/e', true],
    ['http://127.0.0.1/e', true],
    ['http://[::1]:3000', true],
    ['http://example.com/e', false],
    ['http://10.0.0.5/e', false],
    ['http://localhost.example.com/', false],
    ['ftp://example.com', false],
    ['HTTPS://example.com', false],
  ])('%s is secure: %s', (url, secure) => {
    expect(isSecureUrl(url)).toBe(secure);
    expect(SecureUrlSchema.safeParse(url).success).toBe(secure);
  });

  it('carries the rule into the JSON Schema', () => {
    expect(zodToSchema(SecureUrlSchema).pattern).toBe(SECURE_URL.source);
  });
});
