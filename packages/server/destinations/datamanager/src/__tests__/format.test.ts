import { getEvent } from '@walkeros/core';
import type { Event } from '../types';
import {
  formatTimestamp,
  formatAdIdentifiers,
  formatUserData,
  formatEvent,
} from '../format';

describe('format utilities', () => {
  describe('formatTimestamp', () => {
    test('formats timestamp to RFC 3339', () => {
      const timestamp = 1647261462000; // 2022-03-14T10:57:42.000Z
      const result = formatTimestamp(timestamp);

      expect(result).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      expect(new Date(result).getTime()).toBe(timestamp);
    });
  });

  describe('formatAdIdentifiers', () => {
    test('extracts gclid from mapped data', () => {
      const data = { gclid: 'TeSter' };

      const result = formatAdIdentifiers(data);

      expect(result).toEqual({
        gclid: 'TeSter',
      });
    });

    test('extracts gbraid and wbraid', () => {
      const data = {
        gbraid: 'ios-attribution-id',
        wbraid: 'web-to-app-id',
      };

      const result = formatAdIdentifiers(data);

      expect(result).toEqual({
        gbraid: 'ios-attribution-id',
        wbraid: 'web-to-app-id',
      });
    });

    test('extracts sessionAttributes', () => {
      const data = {
        sessionAttributes: 'gad_source=1&gad_campaignid=123',
      };

      const result = formatAdIdentifiers(data);

      expect(result).toEqual({
        sessionAttributes: 'gad_source=1&gad_campaignid=123',
      });
    });

    test('extracts all identifiers', () => {
      const data = {
        gclid: 'test-gclid',
        gbraid: 'test-gbraid',
        wbraid: 'test-wbraid',
        sessionAttributes: 'gad_source=1',
      };

      const result = formatAdIdentifiers(data);

      expect(result).toEqual({
        gclid: 'test-gclid',
        gbraid: 'test-gbraid',
        wbraid: 'test-wbraid',
        sessionAttributes: 'gad_source=1',
      });
    });

    test('ignores non-string values', () => {
      const data = {
        gclid: 123, // Not a string
        gbraid: null,
        wbraid: undefined,
      };

      const result = formatAdIdentifiers(data);

      expect(result).toBeUndefined();
    });

    test('returns undefined when no identifiers found', () => {
      const data = {};

      const result = formatAdIdentifiers(data);

      expect(result).toBeUndefined();
    });
  });

  describe('formatUserData', () => {
    test('extracts and hashes email from mapped data', async () => {
      const data = { email: 'user@example.com' };

      const result = await formatUserData(data);

      expect(result).toBeDefined();
      expect(result?.userIdentifiers).toHaveLength(1);
      expect(result?.userIdentifiers[0]).toHaveProperty('emailAddress');
    });

    test('extracts and hashes phone from mapped data', async () => {
      const data = { phone: '+1234567890' };

      const result = await formatUserData(data);

      expect(result).toBeDefined();
      expect(result?.userIdentifiers).toHaveLength(1);
      expect(result?.userIdentifiers[0]).toHaveProperty('phoneNumber');
    });

    test('extracts address with hashed names', async () => {
      const data = {
        firstName: 'John',
        lastName: 'Doe',
        regionCode: 'us',
        postalCode: '12345',
      };

      const result = await formatUserData(data);

      expect(result).toBeDefined();
      expect(result?.userIdentifiers).toHaveLength(1);
      expect(result?.userIdentifiers[0]).toMatchObject({
        address: {
          givenName: expect.any(String),
          familyName: expect.any(String),
          regionCode: 'US', // Uppercased
          postalCode: '12345', // Not hashed
        },
      });
    });

    test('combines multiple user identifiers', async () => {
      const data = {
        email: 'test@example.com',
        phone: '+1234567890',
        firstName: 'John',
        lastName: 'Doe',
        regionCode: 'us',
        postalCode: '12345',
      };

      const result = await formatUserData(data);

      expect(result).toBeDefined();
      expect(result?.userIdentifiers.length).toBe(3); // email, phone, address
      expect(result?.userIdentifiers.length).toBeLessThanOrEqual(10);
    });

    test('returns undefined when no identifiers found', async () => {
      const data = {};

      const result = await formatUserData(data);

      expect(result).toBeUndefined();
    });
  });

  describe('formatEvent', () => {
    test('formats complete event with mapped data', async () => {
      const event = getEvent('order complete');
      const mappedData = {
        transactionId: 'TXN-123',
        conversionValue: 99.99,
        currency: 'usd',
      };

      const result = await formatEvent(event, mappedData);

      expect(result).toMatchObject({
        eventTimestamp: expect.any(String),
        transactionId: 'TXN-123',
        conversionValue: 99.99,
        currency: 'usd',
      });
    });

    test('returns only timestamp when no mapped data', async () => {
      const event = getEvent('page view');

      const result = await formatEvent(event);

      expect(result).toEqual({
        eventTimestamp: expect.any(String),
      });
      expect(result.transactionId).toBeUndefined();
      expect(result.userId).toBeUndefined();
    });

    test('includes userId when mapped', async () => {
      const event = getEvent('page view');
      const mappedData = { userId: 'user-123' };

      const result = await formatEvent(event, mappedData);

      expect(result.userId).toBe('user-123');
    });

    test('includes clientId when mapped', async () => {
      const event = getEvent('page view');
      const mappedData = { clientId: 'GA-CLIENT-123' };

      const result = await formatEvent(event, mappedData);

      expect(result.clientId).toBe('GA-CLIENT-123');
    });

    test('includes eventName when mapped', async () => {
      const event = getEvent('page view');
      const mappedData = { eventName: 'page_view' };

      const result = await formatEvent(event, mappedData);

      expect(result.eventName).toBe('page_view');
    });

    test('includes eventSource when mapped', async () => {
      const event = getEvent('page view');
      const mappedData = { eventSource: 'WEB' };

      const result = await formatEvent(event, mappedData);

      expect(result.eventSource).toBe('WEB');
    });

    test('includes user data when mapped', async () => {
      const event = getEvent('page view');
      const mappedData = {
        email: 'test@example.com',
        phone: '+1234567890',
      };

      const result = await formatEvent(event, mappedData);

      expect(result.userData).toBeDefined();
      expect(result.userData?.userIdentifiers).toHaveLength(2);
    });

    test('sends a currency of another form as mapped and names it', async () => {
      const event = getEvent('page view');
      const mappedData = { currency: 'TOOLONG' };
      const warned: string[] = [];

      const result = await formatEvent(event, mappedData, [], warned);

      expect(result.currency).toBe('TOOLONG');
      expect(warned).toEqual(['currency (not three upper-case letters)']);
    });

    test('includes all fields when fully mapped', async () => {
      const event = getEvent('order complete');
      const mappedData = {
        transactionId: 'ORDER-123',
        userId: 'user-456',
        clientId: 'GA-789',
        email: 'customer@example.com',
        conversionValue: 299.99,
        currency: 'USD',
        eventName: 'purchase',
        eventSource: 'WEB',
        gclid: 'test-gclid',
      };

      const result = await formatEvent(event, mappedData);

      expect(result).toMatchObject({
        eventTimestamp: expect.any(String),
        transactionId: 'ORDER-123',
        userId: 'user-456',
        clientId: 'GA-789',
        conversionValue: 299.99,
        currency: 'USD',
        eventName: 'purchase',
        eventSource: 'WEB',
      });
      expect(result.userData).toBeDefined();
      expect(result.adIdentifiers).toEqual({ gclid: 'test-gclid' });
    });

    test('uses mapped consent from data (boolean values)', async () => {
      const event = getEvent('order complete');
      const mappedData = {
        adUserData: true,
        adPersonalization: false,
      };

      const result = await formatEvent(event, mappedData);

      expect(result.consent).toEqual({
        adUserData: 'CONSENT_GRANTED',
        adPersonalization: 'CONSENT_DENIED',
      });
    });

    test('a mapped boolean sends its one field', async () => {
      const event = getEvent('order complete');
      event.consent = { marketing: true, personalization: true };
      const mappedData = {
        adUserData: false,
      };

      const result = await formatEvent(event, mappedData);

      expect(result.consent).toEqual({
        adUserData: 'CONSENT_DENIED',
      });
    });
  });

  describe('dropped values', () => {
    const absent = undefined;
    it.each<
      [
        data: Record<string, unknown>,
        dropped: string[],
        read: (event: Event) => unknown,
        sent: unknown,
      ]
    >([
      [
        { foo: 1 },
        ['foo (not sent by this destination)'],
        (event) => Object.keys(event).find((key) => key === 'foo'),
        absent,
      ],
      [
        { additionalEventParameters: { a: 'b' } },
        ['additionalEventParameters (not sent by this destination)'],
        (event) =>
          Object.keys(event).find((key) => key === 'additionalEventParameters'),
        absent,
      ],
      [
        { conversionValue: '149.99' },
        ['conversionValue (not a number)'],
        (event) => event.conversionValue,
        absent,
      ],
      [
        { email: ['a@b.de'] },
        ['email (not a string)'],
        (event) => event.userData,
        absent,
      ],
      [
        { transactionId: true },
        ['transactionId (not a string or number)'],
        (event) => event.transactionId,
        absent,
      ],
      [
        { userId: 42 },
        ['userId (not a string)'],
        (event) => event.userId,
        absent,
      ],
      [
        { email: 'no-at-sign' },
        ['email (not an email address)'],
        (event) => event.userData,
        absent,
      ],
      [
        { phone: '030 1234567' },
        ['phone (not E.164 with a country code)'],
        (event) => event.userData,
        absent,
      ],
      [
        { firstName: 'Jane', postalCode: '10115' },
        ['address (missing lastName, regionCode)'],
        (event) => event.userData,
        absent,
      ],
      [
        {
          firstName: 'Mr.',
          lastName: 'Doe',
          regionCode: 'DE',
          postalCode: '10115',
        },
        ['firstName (only a title)', 'address (missing firstName)'],
        (event) => event.userData,
        absent,
      ],
      [
        {
          firstName: 'J',
          lastName: 'Jr.',
          regionCode: 'DE',
          postalCode: '10115',
        },
        ['lastName (only a suffix)', 'address (missing lastName)'],
        (event) => event.userData,
        absent,
      ],
      [
        { firstName: 'J', lastName: 'D', regionCode: 'DEU', postalCode: '1' },
        ['regionCode (not two letters)', 'address (missing regionCode)'],
        (event) => event.userData,
        absent,
      ],
      [
        { firstName: 'J', lastName: 'D', regionCode: 'DE', postalCode: 10115 },
        ['postalCode (not a string)', 'address (missing postalCode)'],
        (event) => event.userData,
        absent,
      ],
      [
        { eventSource: 'WEBSITE' },
        ['eventSource (not WEB, APP, IN_STORE, PHONE, MESSAGE or OTHER)'],
        (event) => event.eventSource,
        absent,
      ],
      [
        { adUserData: 'yes' },
        ['adUserData (not a boolean)'],
        (event) => event.consent?.adUserData,
        absent,
      ],
      [
        { cartData: { items: [] } },
        ['cartData (no items)'],
        (event) => event.cartData,
        absent,
      ],
      [
        { cartData: { items: [{ itemId: 'A', price: 1 }], foo: 1 } },
        [
          'cartData.foo (not sent by this destination)',
          'cartData.items[0].price (not sent by this destination)',
        ],
        (event) => event.cartData,
        { items: [{ itemId: 'A' }] },
      ],
      [{ email: '   ', phone: '' }, [], (event) => event.userData, absent],
    ])(
      'reports what it does not send: %j',
      async (data, dropped, read, sent) => {
        const reported: string[] = [];

        const result = await formatEvent(
          getEvent('order complete'),
          data,
          reported,
        );

        expect(reported.sort()).toEqual([...dropped].sort());
        expect(read(result)).toEqual(sent);
      },
    );
  });
});
