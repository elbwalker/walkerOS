import type { Logger } from '@walkeros/core';
import type { Normalizer } from '@walkeros/server-core';
import { phoneDigits } from '@walkeros/server-core';
import { userDataKeys } from './userData';

const trimLower: Normalizer = (value) => value.trim().toLowerCase();

const lettersAndNumbers: Normalizer = (value) =>
  value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const name: Normalizer = (value) =>
  value.toLowerCase().replace(/\p{P}/gu, '').trim();

// Meta's normalization table maps these words; any other value to its initial.
const GENDERS = new Map([
  ['girl', 'f'],
  ['woman', 'f'],
  ['boy', 'm'],
]);

const gender: Normalizer = (value) => {
  const word = trimLower(value);
  return GENDERS.get(word) ?? word.charAt(0);
};

const birthDate: Normalizer = (value) => {
  const date = value.trim();
  return /^\d{4}\p{P}?\d{2}\p{P}?\d{2}$/u.test(date)
    ? date.replace(/\D/g, '')
    : date;
};

// The user_data keys Meta requires hashed, with the formatting rules applied
// before hashing:
// https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/customer-information-parameters
export const normalizers = {
  em: trimLower,
  ph: phoneDigits,
  fn: name,
  ln: name,
  db: birthDate,
  ge: gender,
  ct: lettersAndNumbers,
  st: lettersAndNumbers,
  zp: (value) => {
    const zip = trimLower(value);
    if (/^\d{5}[\s-]?\d{4}$/.test(zip)) return zip.slice(0, 5);
    return zip.replace(/[\s-]/g, '');
  },
  country: lettersAndNumbers,
  external_id: (value) => value,
} satisfies Record<string, Normalizer>;

export type HashKey = keyof typeof normalizers;

/** The user_data keys Meta takes unhashed, sent as mapped. */
export const clear = userDataKeys.filter(
  (key) => !Object.hasOwn(normalizers, key),
);

/**
 * The normalizers, with a WARN line for a date of birth, gender or country
 * that cannot match.
 */
export function getNormalizers(
  logger: Logger.Instance,
): Record<HashKey, Normalizer> {
  return {
    ...normalizers,
    db: (value) => {
      const date = birthDate(value);
      if (!/^\d{8}$/.test(date))
        logger.warn(
          'Meta user_data db is not YYYYMMDD after normalization and cannot match',
        );
      return date;
    },
    ge: (value) => {
      const ge = gender(value);
      if (ge !== 'f' && ge !== 'm')
        logger.warn(
          'Meta user_data ge is neither f nor m after normalization and cannot match',
        );
      return ge;
    },
    country: (value) => {
      const country = lettersAndNumbers(value);
      if (!/^[a-z]{2}$/.test(country))
        logger.warn(
          'Meta user_data country is not a 2-letter code after normalization and cannot match',
        );
      return country;
    },
  };
}
