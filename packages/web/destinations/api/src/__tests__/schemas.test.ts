import { isObject } from '@walkeros/core';
import { SettingsSchema, settings } from '../schemas';

describe('schemas', () => {
  it('headers text keeps secrets out of the browser', () => {
    const properties = settings.properties;
    const headers =
      isObject(properties) && isObject(properties.headers)
        ? properties.headers.description
        : undefined;

    expect(headers).not.toMatch(/Authorization|Bearer/);
    expect(headers).toMatch(/never a secret/);
  });

  it.each<[string, Record<string, unknown>, string[]]>([
    ['beacon alone', {}, []],
    [
      'beacon with headers',
      { headers: { 'X-Key': 'public' } },
      ['API destination cannot send settings.headers with transport beacon'],
    ],
    [
      'beacon with PUT',
      { method: 'PUT' },
      [
        'API destination cannot send a method other than POST with transport beacon',
      ],
    ],
  ])('settings take %s', (_, beacon, messages) => {
    const parsed = SettingsSchema.safeParse({
      url: 'https://api.example.com/',
      transport: 'beacon',
      ...beacon,
    });

    expect(
      parsed.success ? [] : parsed.error.issues.map(({ message }) => message),
    ).toEqual(messages);
    expect(settings).toMatchObject({
      if: { properties: { transport: { const: 'beacon' } } },
      then: { properties: { headers: { maxProperties: 0 } } },
    });
  });
});
