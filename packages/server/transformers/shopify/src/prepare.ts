import { isArray, isDefined, isObject } from '@walkeros/core';

type Fields = Record<string, unknown>;

/**
 * Shopify's payload, ready for the rules: no nulls or empty texts, ids as
 * text without their `gid://` path, and `money` with numbers beside the
 * amounts of every object.
 */
export function prepare(rawBody: string): Record<string, unknown> | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody, idAsText);
  } catch {
    return undefined;
  }

  const paidIn = isObject(parsed) ? readSets(parsed).currency : undefined;
  const isForeign =
    isObject(parsed) && isDefined(paidIn) && paidIn !== parsed.currency;
  const payload = clean(parsed, isForeign);
  if (!isObject(payload)) return undefined;

  const money = {
    ...moneyOf(payload),
    ...discountOf(payload),
    ...shippingOf(payload),
    ...refundOf(payload),
  };
  return {
    ...payload,
    money,
    ...(isArray(payload.line_items) && { line_items: pricedLines(payload) }),
  };
}

/** `context.source` keeps the digits above 2^53. Node 20 does not pass it. */
function idAsText(
  key: string,
  value: unknown,
  context?: { source?: string },
): unknown {
  if (key !== 'id' && !key.endsWith('_id')) return value;
  if (typeof value === 'number') return context?.source ?? String(value);
  return typeof value === 'string'
    ? value.replace(/^gid:\/\/[^?]*\/([^/?]+).*$/, '$1')
    : value;
}

function clean(value: unknown, isForeign: boolean): unknown {
  if (value === null || value === '') return undefined;
  if (isArray(value))
    return value.map((item) => clean(item, isForeign)).filter(isDefined);
  if (!isObject(value)) return value;

  const fields: Fields = Object.fromEntries(
    Object.entries(value)
      .map(([key, child]) => [key, clean(child, isForeign)])
      .filter(([, child]) => isDefined(child)),
  );
  const money = readMoney(fields, isForeign);
  return Object.keys(money).length ? { ...fields, money } : fields;
}

/**
 * The amounts of one object: what the buyer paid, else its plain amounts. When
 * the buyer paid in another currency than the payload's own, or it names none,
 * a plain amount counts only beside a currency of its own.
 */
function readMoney(fields: Fields, isForeign: boolean): Fields {
  const money = readSets(fields);
  if (money.currency) return money;
  if (isForeign && !isDefined(fields.currency)) return {};

  for (const [key, amount] of Object.entries(fields))
    if (
      /(price|amount|tax|discounts)$/.test(key) &&
      isDefined(toNumber(amount))
    )
      money[key] = toNumber(amount);
  if (Object.keys(money).length && isDefined(fields.currency))
    money.currency = fields.currency;
  return money;
}

/** The amounts the buyer paid, from the `*_set` fields of one object. */
function readSets(fields: Fields): Fields {
  const money: Fields = {};
  for (const [key, set] of Object.entries(fields)) {
    if (!key.endsWith('_set') || !isObject(set)) continue;
    const paid = set.presentment_money;
    if (!isObject(paid) || !paid.currency_code) continue;
    money[key.slice(0, -4)] = toNumber(paid.amount);
    money.currency = paid.currency_code;
  }
  return money;
}

/** The allocated amounts of the order's discounts, or of the line's own. */
function allocated(order: Fields, line: Fields, ofOrder: boolean): unknown[] {
  const applications = list(order.discount_applications);
  return list(line.discount_allocations)
    .filter(({ discount_application_index: index }) => {
      const application =
        typeof index === 'number' ? applications[index] : undefined;
      return (application?.target_selection === 'all') === ofOrder;
    })
    .map((allocation) => moneyOf(allocation).amount);
}

function discountOf(order: Fields): Fields {
  const discount = sum(
    list(order.line_items).flatMap((line) => allocated(order, line, true)),
  );
  return discount ? { discount } : {};
}

/** The lines with the price of one unit after the line's own discounts. */
function pricedLines(order: Fields): Fields[] {
  return list(order.line_items).map((line) => {
    const { quantity } = line;
    const { price, ...money } = moneyOf(line);
    const off = sum(allocated(order, line, false));
    if (off === undefined) return { ...line, money };
    if (!off || !quantity) return line;
    if (typeof price !== 'number' || typeof quantity !== 'number') return line;
    return {
      ...line,
      money: { ...money, price: round(price - off / quantity) },
    };
  });
}

/** Shipping after its discounts. Shopify's own total is before them. */
function shippingOf(order: Fields): Fields {
  if (!isArray(order.shipping_lines)) return {};
  const prices = list(order.shipping_lines).map(moneyOf);
  return {
    shipping: sum(prices.map((money) => money.discounted_price ?? money.price)),
  };
}

/** The money a refund paid back. 0 when none moved. */
function refundOf(refund: Fields): Fields {
  if (!isArray(refund.transactions)) return {};
  const paid = list(refund.transactions).filter(
    ({ kind, status }) =>
      kind === 'refund' && (status === 'success' || status === 'pending'),
  );
  const currency =
    paid[0]?.currency ?? moneyOf(list(refund.refund_line_items)[0]).currency;
  return {
    refunded: sum(paid.map(({ amount }) => toNumber(amount))),
    ...(isDefined(currency) && { currency }),
  };
}

function list(value: unknown): Fields[] {
  return isArray(value) ? value.filter(isObject) : [];
}

function moneyOf(value: unknown): Fields {
  return isObject(value) && isObject(value.money) ? value.money : {};
}

function toNumber(value: unknown): number | undefined {
  const number = typeof value === 'string' ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number)
    ? number
    : undefined;
}

/** Undefined when one amount is, so a sum is never short of it. */
function sum(amounts: unknown[]): number | undefined {
  let total = 0;
  for (const amount of amounts) {
    if (typeof amount !== 'number') return undefined;
    total += amount;
  }
  return round(total);
}

function round(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
