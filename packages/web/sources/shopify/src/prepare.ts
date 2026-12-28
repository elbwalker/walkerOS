import {
  getByPath,
  isArray,
  isDefined,
  isObject,
  isString,
} from '@walkeros/core';

type Fields = Record<string, unknown>;

/**
 * Checkout and order pages hold an access key in their query, and so does a
 * page that carries the address of one in its own query.
 */
const KEYED_PAGE = /^https?:.*(\/|%2F)(checkouts|orders)([/?#]|%2F|$)/i;

/**
 * Shopify's event, ready for the rules: no nulls or empty texts, ids without
 * their `gid://` path, no access keys. The `coupon` of a checkout and the
 * computed amounts, under `money`, are added.
 */
export function prepare(event: unknown): Record<string, unknown> | undefined {
  const prepared = clean(event);
  if (!isObject(prepared)) return undefined;

  const { data } = prepared;
  if (!isObject(data)) return prepared;
  const { cart, cartLine, checkout } = data;
  return {
    ...prepared,
    data: {
      ...data,
      ...(isObject(cart) && {
        cart: { ...cart, lines: list(cart, 'lines').map(pricedCartLine) },
      }),
      ...(isObject(cartLine) && { cartLine: pricedCartLine(cartLine) }),
      ...(isObject(checkout) && { checkout: withMoney(checkout) }),
    },
  };
}

function clean(value: unknown): unknown {
  if (value === null || value === '') return undefined;
  if (isString(value)) {
    if (value.startsWith('gid://shopify/'))
      return value.split('?')[0].split('/').pop();
    return isKeyed(value) ? value.split(/[?#]/)[0] : value;
  }
  if (isArray(value)) return value.map(clean).filter(isDefined);
  if (!isObject(value)) return value;

  const { href } = value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !isKeyed(href) || (key !== 'search' && key !== 'hash'))
      .map(([key, child]) => [key, clean(child)])
      .filter(([, child]) => isDefined(child)),
  );
}

function isKeyed(url: unknown): boolean {
  return isString(url) && KEYED_PAGE.test(url);
}

function withMoney(checkout: Fields): Fields {
  const lines = list(checkout, 'lineItems');
  const orderDiscounts = lines
    .flatMap((line) => list(line, 'discountAllocations'))
    .filter(
      (allocation) =>
        getByPath(allocation, 'discountApplication.targetSelection') === 'ALL',
    );
  const code = list(checkout, 'discountApplications').find(
    ({ type }) => type === 'DISCOUNT_CODE',
  );

  return {
    ...checkout,
    coupon: code?.title,
    lineItems: lines.map((line) => priced(line, 'finalLinePrice.amount')),
    money: {
      discount: sum(orderDiscounts, 'amount.amount') || undefined,
      shipping: shippingOf(checkout),
    },
  };
}

function pricedCartLine(line: Fields): Fields {
  return priced(line, 'cost.totalAmount.amount');
}

/** A line with the price of one unit after the line's own discounts. */
function priced(line: Fields, path: string): Fields {
  const { quantity } = line;
  const total = getByPath(line, path);
  const price =
    typeof total === 'number' && typeof quantity === 'number' && quantity
      ? round(total / quantity)
      : undefined;
  return { ...line, money: { price } };
}

/** Shipping after its discounts, where the event says so. */
function shippingOf(checkout: Fields): unknown {
  const options = list(checkout, 'delivery.selectedDeliveryOptions');
  const discounted = options.length
    ? sum(options, 'costAfterDiscounts.amount')
    : undefined;
  return discounted ?? getByPath(checkout, 'shippingLine.price.amount');
}

function list(value: unknown, path: string): Fields[] {
  const found = getByPath(value, path);
  return isArray(found) ? found.filter(isObject) : [];
}

/** Undefined when one amount is, so a sum is never short of it. */
function sum(items: Fields[], path: string): number | undefined {
  let total = 0;
  for (const item of items) {
    const amount = getByPath(item, path);
    if (typeof amount !== 'number') return undefined;
    total += amount;
  }
  return round(total);
}

function round(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
