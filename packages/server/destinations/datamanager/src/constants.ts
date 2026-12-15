/**
 * The values and keys Google's Data Manager API takes. The settings schema,
 * the types and format.ts derive from these lists, so each is defined once.
 * https://developers.google.com/data-manager/api/reference/rest/v1/Event
 */

/** Google's EventSource values. */
export const EVENT_SOURCES = [
  'WEB',
  'APP',
  'IN_STORE',
  'PHONE',
  'MESSAGE',
  'OTHER',
] as const;

/** The mapped keys this destination sends; any other key is reported. */
export const KNOWN_KEYS = [
  'transactionId',
  'clientId',
  'userId',
  'email',
  'phone',
  'firstName',
  'lastName',
  'regionCode',
  'postalCode',
  'gclid',
  'gbraid',
  'wbraid',
  'sessionAttributes',
  'conversionValue',
  'currency',
  'cartData',
  'eventName',
  'appInstanceId',
  'storeId',
  'ipAddress',
  'userAgent',
  'eventSource',
  'adUserData',
  'adPersonalization',
  'params',
  'userProperties',
  'device',
  'location',
] as const;

/**
 * Google's DeviceInfo fields a mapped `device` sends; ipAddress and
 * userAgent keep their own keys and defaults.
 */
export const DEVICE_INFO_KEYS = [
  'category',
  'languageCode',
  'screenHeight',
  'screenWidth',
  'operatingSystem',
  'operatingSystemVersion',
  'model',
  'brand',
  'browser',
  'browserVersion',
] as const;

/** The DeviceInfo fields Google takes as integers. */
export const DEVICE_INTEGER_KEYS = ['screenHeight', 'screenWidth'] as const;

/** Google's EventLocation fields a mapped `location` sends; storeId keeps its key. */
export const EVENT_LOCATION_KEYS = [
  'city',
  'regionCode',
  'subdivisionCode',
  'continentCode',
  'subcontinentCode',
] as const;

/** Google's UserProperties fields; any other key is an additional user property. */
export const USER_PROPERTY_FIELDS = [
  'customerType',
  'customerValueBucket',
] as const;

/**
 * Google Analytics length limits, named on the WARN line when a sent value
 * crosses one. Data Manager's own reference gives no length.
 */
export const MAX_LENGTHS = { eventName: 40, userId: 256 };

/** Event parameters Google takes as top-level Event fields instead. */
export const PARAMS_ON_EVENT_FIELDS = {
  value: 'conversionValue',
  currency: 'currency',
  transaction_id: 'transactionId',
};

/** Google's CartData fields. */
export const CART_DATA_KEYS = [
  'merchantId',
  'merchantFeedLabel',
  'merchantFeedLanguageCode',
  'transactionDiscount',
  'items',
  'couponCodes',
] as const;

/** Google's Item fields. */
export const CART_ITEM_KEYS = [
  'merchantProductId',
  'quantity',
  'unitPrice',
  'itemId',
  'additionalItemParameters',
  'merchantId',
  'merchantFeedLabel',
  'merchantFeedLanguageCode',
  'customVariables',
  'conversionValue',
] as const;
