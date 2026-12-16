import type { WalkerOS } from '@walkeros/core';
import { isObject, isString } from '@walkeros/core';
import { hashUserData } from '@walkeros/server-core';
import type {
  Address,
  AdIdentifiers,
  CartData,
  CartItem,
  Consent,
  DeviceInfo,
  Event,
  EventLocation,
  EventParameter,
  UserData,
  UserIdentifier,
  UserProperties,
  UserProperty,
} from './types';
import {
  CART_DATA_KEYS,
  CART_ITEM_KEYS,
  DEVICE_INFO_KEYS,
  DEVICE_INTEGER_KEYS,
  EVENT_LOCATION_KEYS,
  EVENT_SOURCES,
  KNOWN_KEYS,
  MAX_LENGTHS,
  PARAMS_ON_EVENT_FIELDS,
  USER_PROPERTY_FIELDS,
} from './constants';
import type { HashKey } from './hash';
import { normalizePostalCode, normalizeRegionCode, normalizers } from './hash';

// Every mapped value that is not sent gets one entry in `dropped`: its key
// and why, never the value. A blank value is no value: absent, not reported.
// A value sent past a Google limit gets one entry in `warned`, the same way.

type Data = Record<string, unknown>;

const EVENT_SOURCE_NAMES = `${EVENT_SOURCES.slice(0, -1).join(', ')} or ${EVENT_SOURCES[EVENT_SOURCES.length - 1]}`;

export function isBlank(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (isString(value) && value.trim() === '')
  );
}

/** The string under `key`; a value of another type is reported. */
function stringOf(
  data: Data,
  key: string,
  dropped: string[],
): string | undefined {
  const value = data[key];
  if (isBlank(value)) return undefined;
  if (isString(value)) return value;
  dropped.push(`${key} (not a string)`);
  return undefined;
}

/** The object under `path`; a value of another type is reported. */
function objectOf(
  value: unknown,
  path: string,
  dropped: string[],
): Data | undefined {
  if (isBlank(value)) return undefined;
  if (isObject(value)) return value;
  dropped.push(`${path} (not an object)`);
  return undefined;
}

/**
 * Google takes a string: a finite number or a boolean goes in its string
 * form, another value as resolved and named in `warned`.
 */
function stringForm(value: unknown, path: string, warned: string[]): unknown {
  if (isString(value)) return value;
  if (
    (typeof value === 'number' && Number.isFinite(value)) ||
    typeof value === 'boolean'
  )
    return String(value);
  warned.push(`${path} (not a string, number or boolean)`);
  return value;
}

/** The known key a name stands for, typed by its list. */
function knownKey<K extends string>(
  keys: readonly K[],
  key: string,
): K | undefined {
  return keys.find((known) => known === key);
}

/**
 * Format walkerOS event timestamp to RFC 3339 format
 * https://developers.google.com/data-manager/api/reference/rest/v1/Event
 *
 * walkerOS timestamp is in milliseconds, RFC 3339 format: "2024-01-15T10:30:00Z"
 */
export function formatTimestamp(timestamp: number): string {
  return new Date(timestamp).toISOString();
}

/**
 * Format user identifiers from mapped data
 * https://developers.google.com/data-manager/api/reference/rest/v1/UserData
 *
 * User data must be explicitly mapped in the mapping configuration. Google
 * takes up to 10 identifiers; this destination sends at most three: email,
 * phone and address. A key in doNotHash is sent as given.
 */
export async function formatUserData(
  data: Data,
  dropped: string[] = [],
  doNotHash: readonly HashKey[] = [],
): Promise<UserData | undefined> {
  const identifiers: UserIdentifier[] = [];

  // A string under a hashed key that the helper leaves out normalizes to
  // nothing Google can match; a value of another type is reported below.
  const { userData: hashed } = await hashUserData(
    Object.fromEntries(
      Object.entries(data).filter(
        ([key, value]) => Object.hasOwn(normalizers, key) && isString(value),
      ),
    ),
    normalizers,
    doNotHash,
  );

  const email = stringOf(data, 'email', dropped);
  if (email !== undefined) {
    const emailAddress = hashedOf(hashed, 'email');
    if (emailAddress) identifiers.push({ emailAddress });
    else dropped.push('email (not an email address)');
  }

  const phone = stringOf(data, 'phone', dropped);
  if (phone !== undefined) {
    const phoneNumber = hashedOf(hashed, 'phone');
    if (phoneNumber) identifiers.push({ phoneNumber });
    else dropped.push('phone (not E.164 with a country code)');
  }

  const address = formatAddress(data, hashed, dropped);
  if (address) identifiers.push({ address });

  if (identifiers.length === 0) return undefined;

  return { userIdentifiers: identifiers };
}

/** The value hashUserData sent for a key, absent when it left the key out. */
function hashedOf(hashed: Data, key: HashKey): string | undefined {
  const value = hashed[key];
  return isString(value) ? value : undefined;
}

const ADDRESS_KEYS = ['firstName', 'lastName', 'regionCode', 'postalCode'];

/**
 * Google needs all four parts of an address: one that misses any is not
 * sent, and the entry names the missing parts.
 */
function formatAddress(
  data: Data,
  hashed: Data,
  dropped: string[],
): Address | undefined {
  if (ADDRESS_KEYS.every((key) => isBlank(data[key]))) return undefined;

  const given = stringOf(data, 'firstName', dropped);
  const family = stringOf(data, 'lastName', dropped);
  const region = stringOf(data, 'regionCode', dropped);
  const postal = stringOf(data, 'postalCode', dropped);

  const givenName =
    given !== undefined ? hashedOf(hashed, 'firstName') : undefined;
  if (given !== undefined && !givenName)
    dropped.push('firstName (only a title)');

  const familyName =
    family !== undefined ? hashedOf(hashed, 'lastName') : undefined;
  if (family !== undefined && !familyName)
    dropped.push('lastName (only a suffix)');

  const regionCode =
    region !== undefined ? normalizeRegionCode(region) : undefined;
  if (region !== undefined && !regionCode)
    dropped.push('regionCode (not two letters)');

  const postalCode =
    postal !== undefined ? normalizePostalCode(postal) : undefined;

  if (givenName && familyName && regionCode && postalCode)
    return { givenName, familyName, regionCode, postalCode };

  const parts = {
    firstName: givenName,
    lastName: familyName,
    regionCode,
    postalCode,
  };
  const missing = Object.entries(parts)
    .filter(([, value]) => !value)
    .map(([key]) => key);
  dropped.push(`address (missing ${missing.join(', ')})`);
  return undefined;
}

/**
 * Extract and format attribution identifiers from mapped data
 * https://developers.google.com/data-manager/api/reference/rest/v1/AdIdentifiers
 *
 * Attribution identifiers should be mapped explicitly in the mapping configuration.
 * Example: { gclid: 'context.gclid', gbraid: 'context.gbraid' }
 */
export function formatAdIdentifiers(
  data: Data,
  dropped: string[] = [],
): AdIdentifiers | undefined {
  const identifiers: AdIdentifiers = {};

  const gclid = stringOf(data, 'gclid', dropped);
  if (gclid !== undefined) identifiers.gclid = gclid;
  const gbraid = stringOf(data, 'gbraid', dropped);
  if (gbraid !== undefined) identifiers.gbraid = gbraid;
  const wbraid = stringOf(data, 'wbraid', dropped);
  if (wbraid !== undefined) identifiers.wbraid = wbraid;
  const sessionAttributes = stringOf(data, 'sessionAttributes', dropped);
  if (sessionAttributes !== undefined)
    identifiers.sessionAttributes = sessionAttributes;

  return Object.keys(identifiers).length > 0 ? identifiers : undefined;
}

/**
 * Cart data from Google's CartData and Item fields, values kept the way
 * they were mapped. A cart without items is not sent.
 * https://developers.google.com/data-manager/api/reference/rest/v1/Event#CartData
 */
export function formatCartData(
  value: unknown,
  dropped: string[] = [],
): CartData | undefined {
  if (isBlank(value)) return undefined;
  if (!isObject(value)) {
    dropped.push('cartData (not an object)');
    return undefined;
  }

  const items: CartItem[] = [];
  const entries: unknown[] = Array.isArray(value.items) ? value.items : [];
  entries.forEach((entry, index) => {
    const path = `cartData.items[${index}]`;
    if (isObject(entry)) items.push(formatCartItem(entry, path, dropped));
    else dropped.push(`${path} (not an object)`);
  });
  if (items.length === 0) {
    dropped.push('cartData (no items)');
    return undefined;
  }

  const cart: CartData = { items };
  for (const [key, field] of Object.entries(value)) {
    if (key === 'items' || isBlank(field)) continue;
    const known = knownKey(CART_DATA_KEYS, key);
    if (known === undefined || known === 'items')
      dropped.push(`cartData.${key} (not sent by this destination)`);
    else cart[known] = field;
  }
  return cart;
}

function formatCartItem(
  entry: WalkerOS.AnyObject,
  path: string,
  dropped: string[],
): CartItem {
  const item: CartItem = {};
  for (const [key, field] of Object.entries(entry)) {
    if (isBlank(field)) continue;
    const known = knownKey(CART_ITEM_KEYS, key);
    if (known === undefined)
      dropped.push(`${path}.${key} (not sent by this destination)`);
    else item[known] = field;
  }
  return item;
}

/** Google Analytics event parameters, every key as written. */
export function formatParams(
  value: unknown,
  dropped: string[],
  warned: string[],
): EventParameter[] | undefined {
  const params = objectOf(value, 'params', dropped);
  if (!params) return undefined;
  const parameters: EventParameter[] = [];
  for (const [parameterName, field] of Object.entries(params)) {
    if (isBlank(field)) continue;
    const path = `params.${parameterName}`;
    const onEvent = Object.entries(PARAMS_ON_EVENT_FIELDS).find(
      ([param]) => param === parameterName,
    );
    if (onEvent) warned.push(`${path} (use ${onEvent[1]})`);
    const sent = stringForm(field, path, warned);
    if (
      parameterName === 'session_id' &&
      !(isString(sent) && /^\d+$/.test(sent))
    )
      warned.push(`${path} (not an integer)`);
    parameters.push({ parameterName, value: sent });
  }
  return parameters.length > 0 ? parameters : undefined;
}

/**
 * User properties: Google's two fields as resolved, every other key an
 * additional user property as written.
 */
export function formatUserProperties(
  value: unknown,
  dropped: string[],
  warned: string[],
): UserProperties | undefined {
  const properties = objectOf(value, 'userProperties', dropped);
  if (!properties) return undefined;
  const result: UserProperties = {};
  const additional: UserProperty[] = [];
  for (const [propertyName, field] of Object.entries(properties)) {
    if (isBlank(field)) continue;
    const known = knownKey(USER_PROPERTY_FIELDS, propertyName);
    if (known !== undefined) result[known] = field;
    else {
      const path = `userProperties.${propertyName}`;
      additional.push({ propertyName, value: stringForm(field, path, warned) });
    }
  }
  if (additional.length > 0) result.additionalUserProperties = additional;
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * The fields of a mapped `device` or `location` that `keys` names, as
 * resolved; any other key is reported.
 */
export function formatFields<K extends string>(
  value: unknown,
  keys: readonly K[],
  path: 'device' | 'location',
  dropped: string[],
  warned: string[],
): Partial<Record<K, unknown>> | undefined {
  const entries = objectOf(value, path, dropped);
  if (!entries) return undefined;
  const fields: Partial<Record<K, unknown>> = {};
  for (const [key, field] of Object.entries(entries)) {
    if (isBlank(field)) continue;
    const known = knownKey(keys, key);
    if (known === undefined) {
      dropped.push(`${path}.${key} (not sent by this destination)`);
      continue;
    }
    fields[known] = field;
    if (knownKey(DEVICE_INTEGER_KEYS, key) !== undefined) {
      if (!Number.isInteger(field))
        warned.push(`${path}.${key} (not an integer)`);
    } else if (!isString(field)) warned.push(`${path}.${key} (not a string)`);
  }
  return Object.keys(fields).length > 0 ? fields : undefined;
}

/**
 * Format complete event for Data Manager API
 * https://developers.google.com/data-manager/api/reference/rest/v1/Event
 */
export async function formatEvent(
  event: WalkerOS.Event,
  mappedData?: Data,
  dropped: string[] = [],
  warned: string[] = [],
  doNotHash: readonly HashKey[] = [],
): Promise<Event> {
  const dataManagerEvent: Event = {
    eventTimestamp: formatTimestamp(event.timestamp),
  };

  // Use only mapped data (no fallback to event.data)
  const data = mappedData || {};

  for (const [key, value] of Object.entries(data)) {
    if (!isBlank(value) && knownKey(KNOWN_KEYS, key) === undefined)
      dropped.push(`${key} (not sent by this destination)`);
  }

  // Transaction ID for deduplication; a finite number is sent in its string form
  const transactionId = data.transactionId;
  if (isString(transactionId) && !isBlank(transactionId))
    dataManagerEvent.transactionId = transactionId;
  else if (typeof transactionId === 'number' && Number.isFinite(transactionId))
    dataManagerEvent.transactionId = String(transactionId);
  else if (!isBlank(transactionId))
    dropped.push('transactionId (not a string or number)');

  // Client ID (GA): Google's two numbers, or a _ga cookie value
  const clientId = stringOf(data, 'clientId', dropped);
  if (clientId !== undefined) {
    dataManagerEvent.clientId = clientId;
    if (!/^(GA\d\.\d\.)?\d+\.\d+$/.test(clientId))
      warned.push('clientId (not two numbers or a _ga value)');
  }

  // User ID
  const userId = stringOf(data, 'userId', dropped);
  if (userId !== undefined) {
    dataManagerEvent.userId = userId;
    if (userId.length > MAX_LENGTHS.userId)
      warned.push(`userId (over ${MAX_LENGTHS.userId} characters)`);
  }

  // User data
  const userData = await formatUserData(data, dropped, doNotHash);
  if (userData) {
    dataManagerEvent.userData = userData;
  }

  // Attribution identifiers
  const adIdentifiers = formatAdIdentifiers(data, dropped);
  if (adIdentifiers) {
    dataManagerEvent.adIdentifiers = adIdentifiers;
  }

  // Conversion value
  const conversionValue = data.conversionValue;
  if (typeof conversionValue === 'number' && Number.isFinite(conversionValue))
    dataManagerEvent.conversionValue = conversionValue;
  else if (!isBlank(conversionValue))
    dropped.push('conversionValue (not a number)');

  // Currency (ISO 4217)
  const currency = stringOf(data, 'currency', dropped);
  if (currency !== undefined) {
    dataManagerEvent.currency = currency;
    if (!/^[A-Z]{3}$/.test(currency))
      warned.push('currency (not three upper-case letters)');
  }

  // Cart data
  const cartData = formatCartData(data.cartData, dropped);
  if (cartData) dataManagerEvent.cartData = cartData;

  // Event name (for GA4)
  const eventName = stringOf(data, 'eventName', dropped);
  if (eventName !== undefined) {
    dataManagerEvent.eventName = eventName;
    if (eventName.length > MAX_LENGTHS.eventName)
      warned.push(`eventName (over ${MAX_LENGTHS.eventName} characters)`);
  }

  // App instance ID (GA4 app stream)
  const appInstanceId = stringOf(data, 'appInstanceId', dropped);
  if (appInstanceId !== undefined)
    dataManagerEvent.appInstanceId = appInstanceId;

  const params = formatParams(data.params, dropped, warned);
  if (params) dataManagerEvent.additionalEventParameters = params;

  const userProperties = formatUserProperties(
    data.userProperties,
    dropped,
    warned,
  );
  if (userProperties) dataManagerEvent.userProperties = userProperties;

  // Event location: the mapped location fields, then the store ID (Google
  // Ads store sales / IN_STORE events)
  const eventLocation: EventLocation = {
    ...formatFields(
      data.location,
      EVENT_LOCATION_KEYS,
      'location',
      dropped,
      warned,
    ),
  };
  const storeId = stringOf(data, 'storeId', dropped);
  if (storeId !== undefined) eventLocation.storeId = storeId;
  if (Object.keys(eventLocation).length > 0)
    dataManagerEvent.eventLocation = eventLocation;

  // Device info: client IP and user agent, then the mapped device fields
  const deviceInfo: DeviceInfo = {};
  const ipAddress = stringOf(data, 'ipAddress', dropped);
  if (ipAddress !== undefined) deviceInfo.ipAddress = ipAddress;
  const userAgent = stringOf(data, 'userAgent', dropped);
  if (userAgent !== undefined) deviceInfo.userAgent = userAgent;
  Object.assign(
    deviceInfo,
    formatFields(data.device, DEVICE_INFO_KEYS, 'device', dropped, warned),
  );
  if (Object.keys(deviceInfo).length > 0) {
    dataManagerEvent.eventDeviceInfo = deviceInfo;
  }

  // Event source; without one the settings default applies
  if (!isBlank(data.eventSource)) {
    const eventSource = EVENT_SOURCES.find(
      (source) => source === data.eventSource,
    );
    if (eventSource) dataManagerEvent.eventSource = eventSource;
    else dropped.push(`eventSource (not ${EVENT_SOURCE_NAMES})`);
  }

  // A consent value that is no boolean is reported; the mapping below reads
  // booleans only.
  if (!isBlank(data.adUserData) && typeof data.adUserData !== 'boolean')
    dropped.push('adUserData (not a boolean)');
  if (
    !isBlank(data.adPersonalization) &&
    typeof data.adPersonalization !== 'boolean'
  )
    dropped.push('adPersonalization (not a boolean)');

  // Consent from the resolved or mapped booleans only
  const consent: Consent = {};
  if (typeof data.adUserData === 'boolean')
    consent.adUserData = data.adUserData ? 'CONSENT_GRANTED' : 'CONSENT_DENIED';
  if (typeof data.adPersonalization === 'boolean')
    consent.adPersonalization = data.adPersonalization
      ? 'CONSENT_GRANTED'
      : 'CONSENT_DENIED';
  if (Object.keys(consent).length > 0) dataManagerEvent.consent = consent;

  return dataManagerEvent;
}
