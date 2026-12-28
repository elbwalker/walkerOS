import { readFileSync } from 'node:fs';
import path from 'node:path';

/** One of Shopify's published bodies, as text. */
export function sample(name: string): string {
  return readFileSync(path.join(__dirname, 'samples', `${name}.json`), 'utf8');
}

/** The REST order with the subtotal its own total implies (see `orderComplete`). */
export function restOrder(): string {
  const amount = { amount: '587.00', currency_code: 'USD' };
  return JSON.stringify({
    ...JSON.parse(sample('rest-order-450789469')),
    subtotal_price: '587.00',
    subtotal_price_set: { shop_money: amount, presentment_money: amount },
  });
}
