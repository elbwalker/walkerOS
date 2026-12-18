import type {
  ConversionEvent,
  ConversionEventsRequest,
  ConversionValue,
  Env,
  Mapping,
  PushFn,
  UserIdentifier,
  UserInfo,
} from './types';
import {
  getMappingValue,
  isArray,
  isObject,
  mappedData,
  isString,
  reportCause,
  StepError,
  stepId,
} from '@walkeros/core';
import {
  hashUserData,
  leftOutMessage,
  sendServer,
} from '@walkeros/server-core';
import { clear, normalizers, oneValue } from './hash';

// A silent rule has no linkedin call of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (
  event,
  { config, rule, data, env, logger, collector, id },
) {
  const {
    accessToken,
    conversionRuleId,
    apiVersion = '202604',
    doNotHash,
    url = 'https://api.linkedin.com/rest/',
    user_data,
  } = config.settings!;

  // Resolve user data from settings-level mapping
  const userDataCustom = user_data
    ? await getMappingValue(event, { map: user_data }, { collector })
    : {};

  // Merge user data sources: config mapping + event mapping data
  const eventData =
    mappedData({ config, rule, data, collector, logger, id }, { object: true })
      .data ?? {};
  const userData: Record<string, unknown> = {
    ...(isObject(userDataCustom) ? userDataCustom : {}),
    ...(isObject(eventData.user_data) ? eventData.user_data : {}),
  };

  // A mapped email wins over event.user.email
  const {
    userData: user,
    dropped,
    unknown,
  } = await hashUserData(
    { ...userData, email: userData.email ?? event.user.email },
    normalizers,
    doNotHash,
    oneValue,
    clear,
  );
  const leftOut = leftOutMessage('LinkedIn', { unknown, dropped });
  if (leftOut)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'not-sent' },
      leftOut,
      { event: event.name },
    );
  const { email } = user;

  // Build userIds array
  const userIds: UserIdentifier[] = [];

  // SHA256_EMAIL
  if (isString(email)) userIds.push({ idType: 'SHA256_EMAIL', idValue: email });

  // LINKEDIN_FIRST_PARTY_ADS_TRACKING_UUID from li_fat_id
  // Handle both string and context tuple [value, order] formats
  const liFatIdRaw = user.li_fat_id;
  const liFatId = isString(liFatIdRaw)
    ? liFatIdRaw
    : isArray(liFatIdRaw) && isString(liFatIdRaw[0])
      ? liFatIdRaw[0]
      : undefined;
  if (liFatId) {
    userIds.push({
      idType: 'LINKEDIN_FIRST_PARTY_ADS_TRACKING_UUID',
      idValue: liFatId,
    });
  }

  // An event without a user identifier cannot be matched by LinkedIn
  if (userIds.length === 0)
    throw new StepError('No user identifier to send the event with', {
      code: 'missing-input',
    });

  // Build optional userInfo
  let userInfo: UserInfo | undefined;
  const firstName = user.firstName;
  const lastName = user.lastName;
  if (isString(firstName) && isString(lastName) && firstName && lastName) {
    userInfo = { firstName, lastName };
    if (isString(user.title) && user.title) userInfo.title = user.title;
    if (isString(user.companyName) && user.companyName)
      userInfo.companyName = user.companyName;
    if (isString(user.countryCode) && user.countryCode)
      userInfo.countryCode = user.countryCode;
  }

  // Resolve per-event conversion override
  const mappingSettings = (rule?.settings || {}) as Mapping;
  const conversionResolved = mappingSettings.conversion
    ? await getMappingValue(event, mappingSettings.conversion, { collector })
    : undefined;
  const conversionOverride = isObject(conversionResolved)
    ? conversionResolved
    : {};

  // Build conversion URN
  const ruleId = isString(conversionOverride.ruleId)
    ? conversionOverride.ruleId
    : conversionRuleId;
  const conversion = `urn:lla:llaPartnerConversion:${ruleId}`;

  // Build conversion value
  let conversionValue: ConversionValue | undefined;
  const valueRaw = conversionOverride.value;
  const currencyRaw = conversionOverride.currency;
  if (valueRaw !== undefined && valueRaw !== null) {
    conversionValue = {
      currencyCode: isString(currencyRaw) ? currencyRaw : 'USD',
      amount: String(valueRaw),
    };
  }

  // Construct the conversion event
  const conversionEvent: ConversionEvent = {
    conversion,
    conversionHappenedAt: event.timestamp,
    user: {
      userIds,
      ...(userInfo ? { userInfo } : {}),
    },
    eventId: event.id,
  };

  if (conversionValue) {
    conversionEvent.conversionValue = conversionValue;
  }

  // Construct request body
  const body: ConversionEventsRequest = {
    elements: [conversionEvent],
  };

  const endpoint = `${url}conversionEvents`;

  logger.debug('Calling LinkedIn API', {
    endpoint,
    method: 'POST',
    conversion,
    eventId: event.id,
  });

  const sendServerFn = (env as Env)?.sendServer || sendServer;
  await sendServerFn(endpoint, JSON.stringify(body), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
      'X-RestLi-Method': 'BATCH_CREATE',
      'Linkedin-Version': apiVersion,
    },
    timeout: config.timeout,
  });
};
