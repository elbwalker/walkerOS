import type {
  ConversionEvent,
  ConversionEventsRequest,
  ConversionValue,
  Env,
  PushFn,
  UserIdentifier,
  UserInfo,
} from './types';
import {
  getMappingValue,
  isArray,
  isNumber,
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
  mapsKey,
  sendServer,
  withoutRemovedKeys,
} from '@walkeros/server-core';
import { clear, normalizers, oneValue } from './hash';

const USER_INFO_KEYS: ReadonlyArray<keyof UserInfo> = [
  'firstName',
  'lastName',
  'title',
  'companyName',
  'countryCode',
];

export const push: PushFn = async function (event, context) {
  const { rule, logger } = context;
  // LinkedIn takes no event name: an event no rule maps would count as the default
  // conversion.
  if (!rule)
    logger.debug('Event without a mapping rule not sent', {
      event: event.name,
    });
  // A silent rule has no linkedin call of its own: nothing to send.
  else if (!rule.silent) await send(event, context);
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

  // A key a mapping names gets no default, so a consent gate or condition there
  // that drops the value stays in force.
  const named = mapsKey([config.data, rule?.data], ['user_data', 'email']);
  const userDataCustom = await getMappingValue(
    event,
    { map: { ...(named ? {} : { email: 'user.email' }), ...user_data } },
    { collector },
  );

  // Merge user data sources: config mapping + event mapping data
  const eventData =
    mappedData({ config, rule, data, collector, logger, id }, { object: true })
      .data ?? {};
  const userData: Record<string, unknown> = {
    ...withoutRemovedKeys(
      isObject(userDataCustom) ? userDataCustom : {},
      rule,
      'user_data',
    ),
    ...(isObject(eventData.user_data) ? eventData.user_data : {}),
  };

  const {
    userData: user,
    dropped,
    unknown,
  } = await hashUserData(userData, normalizers, doNotHash, oneValue, clear);

  // Resolve per-event conversion override
  const conversionResolved = rule?.settings?.conversion
    ? await getMappingValue(event, rule.settings.conversion, { collector })
    : undefined;
  const {
    id: ruleId,
    value,
    currency,
    ...otherKeys
  } = isObject(conversionResolved) ? conversionResolved : {};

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
  const infoLeftOut = USER_INFO_KEYS.filter(
    (key) => (user[key] ?? '') !== '' && userInfo?.[key] === undefined,
  );

  // One line per push: the cause log keeps one line per step and code.
  const leftOut = [leftOutMessage('LinkedIn', { unknown, dropped })];
  if (infoLeftOut.length)
    leftOut.push(
      `LinkedIn userInfo ${infoLeftOut.join(', ')} left out: LinkedIn takes it as text, together with firstName and lastName`,
    );
  if (Object.keys(otherKeys).length)
    leftOut.push(
      `LinkedIn conversion keys ${Object.keys(otherKeys).join(', ')} left out: a conversion takes id, value and currency`,
    );
  if (leftOut.some(isString))
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'not-sent' },
      leftOut.filter(isString).join('. '),
      { event: event.name },
    );
  const { email, ip } = user;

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

  // PLAINTEXT_IP_ADDRESS
  if (isString(ip) && ip)
    userIds.push({ idType: 'PLAINTEXT_IP_ADDRESS', idValue: ip });

  // LinkedIn matches an event on a user identifier or on both names
  if (userIds.length === 0 && !userInfo)
    throw new StepError('No user identifier to send the event with', {
      code: 'missing-input',
    });

  // Build conversion URN
  const warned: string[] = [];
  const mapped = isString(ruleId) || isNumber(ruleId);
  if (!mapped && mapsKey(rule?.settings?.conversion, ['id']))
    warned.push(
      'LinkedIn conversion id is no rule ID: sent as conversionRuleId',
    );
  const conversion = `urn:lla:llaPartnerConversion:${mapped ? ruleId : conversionRuleId}`;

  // Build conversion value
  let conversionValue: ConversionValue | undefined;
  if (value !== undefined && value !== null) {
    conversionValue = {
      ...(isString(currency) ? { currencyCode: currency } : {}),
      amount: String(value),
    };
    if (!isString(currency))
      warned.push('LinkedIn conversion value sent without currencyCode');
  }
  if (warned.length)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'mapping' },
      warned.join('. '),
      { event: event.name },
      'warn',
    );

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
