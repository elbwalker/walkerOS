import { isArray, isObject } from '@walkeros/core';

const MAX_PRODUCTS = 100;
const MAX_CATEGORIES = 5;

/** [sku, name, category, price, quantity, brand, variant, dimensions]; a value outside its type as mapped. */
type EcProduct = [
  string,
  string | null,
  unknown,
  unknown,
  unknown,
  string | null,
  string | null,
  unknown,
];

type Row = { row: EcProduct } | { invalid: string };

/** A finite number, or a numeric string as its number; undefined otherwise. */
export function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

/** A required argument is missing when undefined, null or empty. */
export function isMissing(value: unknown): value is undefined | null | '' {
  return value === undefined || value === null || value === '';
}

function toText(value: unknown): string | null {
  return isMissing(value) ? null : String(value);
}

/** A number when numeric, null when missing, else as mapped with its reason warned. */
function toOptionalNumber(
  value: unknown,
  name: string,
  warned: string[],
): unknown {
  if (isMissing(value)) return null;
  const number = toNumber(value);
  if (number === undefined) warned.push(`ec_products: ${name} not numeric`);
  return number ?? value;
}

function toCategory(value: unknown, warned: string[]): unknown {
  if (isMissing(value)) return null;
  if (
    typeof value !== 'string' &&
    !(
      isArray(value) &&
      value.length <= MAX_CATEGORIES &&
      value.every((item) => typeof item === 'string')
    )
  )
    warned.push('ec_products: category must be a string or up to 5 strings');
  return value;
}

function toDimensions(value: unknown, warned: string[]): unknown {
  if (isMissing(value)) return null;
  if (!isObject(value)) {
    warned.push('ec_products: customDimensions not an object');
    return value;
  }
  const dimensions: Record<string, string> = {};
  Object.entries(value).forEach(([id, dimension]) => {
    if (!isMissing(dimension)) dimensions[id] = String(dimension);
  });
  return Object.keys(dimensions).length ? dimensions : null;
}

function toRow(product: unknown, warned: string[]): Row {
  if (!isObject(product) || isMissing(product.sku))
    return { invalid: 'ec_products: sku missing' };

  return {
    row: [
      String(product.sku),
      toText(product.name),
      toCategory(product.category, warned),
      toOptionalNumber(product.price, 'price', warned),
      toOptionalNumber(product.quantity, 'quantity', warned),
      toText(product.brand),
      toText(product.variant),
      toDimensions(product.customDimensions, warned),
    ],
  };
}

/**
 * JS product objects -> the ec_products JSON string with the reasons of the
 * values sent outside their type, or the reason it cannot be one. Pure.
 */
export function toEcProducts(
  products: unknown,
): { value: string; warned: string[] } | { invalid: string } {
  if (!isArray(products) || products.length < 1)
    return { invalid: 'ec_products: expected 1 to 100 products' };

  const warned: string[] = [];
  if (products.length > MAX_PRODUCTS)
    warned.push('ec_products: expected 1 to 100 products');

  const rows: EcProduct[] = [];
  for (const product of products) {
    const result = toRow(product, warned);
    if ('invalid' in result) return result;
    rows.push(result.row);
  }

  return { value: JSON.stringify(rows), warned: [...new Set(warned)] };
}
