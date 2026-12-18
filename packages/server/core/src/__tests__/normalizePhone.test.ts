import { normalizePhone, phoneDigits, phoneE164 } from '../normalizePhone';

// E.164 (ITU-T): a + and a country code that never starts with 0, at most 15
// digits. A number after + or 00 is international; digits starting with 1 to 9
// are taken to include the country code (Meta, Snapchat and Pinterest document
// that input). A number starting with a single 0 is national: guessing its
// country would hash another person's number, so it is not sent (ruling
// phone-digits-as-configured-national-zero-left-out).
//
// Sources: "guide" is Google's Data Manager formatting page; "node-util 0.4.1"
// the output of Google's UserDataFormatter; "TikTok" and "Meta" the vendor's
// published example; "ours" a walkerOS rule. The first nine rows are Data
// Manager's own, with the expected values of the ruling above.
type Row = [
  input: string | number,
  expected: string | undefined,
  source: string,
];

describe('normalizePhone', () => {
  it.each<Row>([
    ['+1 (800) 555-0100', '+18005550100', 'node-util 0.4.1'],
    [
      '+49 170 1234567',
      '+491701234567',
      'guide ("All characters after the plus sign must be digits")',
    ],
    ['0049 30 1234567', '+49301234567', 'ours (ITU 00 prefix)'],
    [
      '+49 (0)30 1234567',
      '+49301234567',
      'ours (a parenthesized (0) after + or 00 is the optional trunk prefix)',
    ],
    [
      '(800) 555-0100',
      '+8005550100',
      'ours (digits starting with 1 to 9 carry the country code)',
    ],
    ['030 1234567', undefined, 'ours (a single 0: national)'],
    [
      '491701234567',
      '+491701234567',
      'ours (digits starting with 1 to 9 carry the country code)',
    ],
    [
      '+0301234567',
      undefined,
      'ours (E.164 country codes do not start with 0)',
    ],
    ['+1234567890123456', undefined, 'guide (E.164: at most 15 digits)'],
    ['(+1)2133734253', '+12133734253', 'TikTok'],
    ['0049 151 23456789', '+4915123456789', 'ours (ITU 00 prefix)'],
    ['+49 (0)151 23456789', '+4915123456789', 'ours (trunk prefix)'],
    ['16505551212', '+16505551212', "Meta (its normalized '(650)555-1212')"],
    [16505551212, '+16505551212', 'ours (a number is read as its digits)'],
    ['0151 23456789', undefined, 'ours (a single 0: national)'],
    ['0 0151 23456789', undefined, 'ours (a single 0 before a separator)'],
    ['(0)151 23456789', undefined, 'ours (a single 0 in parentheses)'],
    ['+49 30 (0)1234567', undefined, 'ours'],
    ['0011 49 170 1234567', undefined, "ours (Australia's 0011)"],
    ['001 49 170 1234567', undefined, "ours (Korea's 001)"],
    ['001 202 555 0123', '+12025550123', 'ours'],
  ])('normalizePhone(%j) is %j: %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it('gives hashUserData the + form, the digits form and the reason', () => {
    expect(phoneE164('+49 151 23456789')).toBe('+4915123456789');
    expect(phoneDigits('+49 151 23456789')).toBe('4915123456789');
    expect(phoneE164('0151 23456789')).toBe('');
    expect(phoneDigits('0151 23456789')).toBe('');
    expect(phoneE164.leftOut).toBe(
      'a national number without country code, or not E.164',
    );
    expect(phoneDigits.leftOut).toBe(phoneE164.leftOut);
  });
});
