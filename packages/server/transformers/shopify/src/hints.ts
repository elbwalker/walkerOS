import type { Hint } from '@walkeros/core';

export const hints: Hint.Hints = {
  wiring: {
    text: "Place this transformer on the before chain of an HTTP source, routed by the header x-shopify-topic, so other requests to the source pass it by. The source's config.ingest must map headers and rawBody: the signature covers the body exactly as received, so the parsed body does not work. A delivery without one of them is answered with 500 and the ERROR line names the missing key. Set async: { POST: false } on the source, so Shopify gets its answer after delivery and sends an order again when a destination failed. In Shopify, choose JSON as the webhook format: the express source does not read XML, so rawBody is missing although it is mapped.",
    code: [
      {
        lang: 'json',
        code: JSON.stringify(
          {
            sources: {
              http: {
                package: '@walkeros/server-source-express',
                config: {
                  async: { POST: false },
                  settings: { paths: ['/collect', '/shopify'] },
                  ingest: {
                    map: {
                      headers: { key: 'headers' },
                      rawBody: { key: 'rawBody' },
                    },
                  },
                },
                before: {
                  match: {
                    key: 'ingest.headers.x-shopify-topic',
                    operator: 'exists',
                    value: '',
                  },
                  next: 'shopify',
                },
              },
            },
            transformers: {
              shopify: {
                package: '@walkeros/server-transformer-shopify',
                config: {
                  settings: { secret: '$secret.SHOPIFY_WEBHOOK_SECRET' },
                },
              },
            },
          },
          null,
          2,
        ),
      },
    ],
  },
  secret: {
    text: 'secret is required: the flow does not start without it (Config settings secret missing). While the secret is rotated, list both: ["$secret.SHOPIFY_WEBHOOK_SECRET", "$secret.SHOPIFY_WEBHOOK_SECRET_OLD"]. Any match passes. A request with a wrong or missing signature is answered with 401 and nothing of it is read.',
  },
  mapping: {
    text: "orders/create is order complete, refunds/create is order refund, any other topic is shopify <topic> with its id only. A rule in settings.mapping changes that per topic: extend adds to the default rule, a rule without extend or remove replaces it, ignore: true drops the topic. A value is a path in Shopify's payload. Amounts are ready as numbers in the buyer's currency under money, beside the object they belong to: money.total_price, money.currency, line_items.0.money.price (one unit after the line's own discounts), money.discount (the discount on the whole order), money.shipping (after its discounts) and money.refunded.",
    code: [
      {
        lang: 'json',
        code: JSON.stringify(
          {
            mapping: {
              'orders/create': {
                extend: { policy: { 'user.email': 'email' } },
              },
              'draft_orders/create': {
                name: 'quote create',
                data: { map: { id: 'id', status: 'status' } },
              },
              'carts/update': { ignore: true },
            },
          },
          null,
          2,
        ),
      },
    ],
  },
  'personal-data': {
    text: "By default the customer id (user.id) is the only thing an event says about the person: no email, phone, name, address or note. A rule in settings.mapping adds what you name. The decoder sets no consent, since Shopify's webhooks carry none, so a destination with a consent rule does not get an order until the flow adds the visitor's consent.",
  },
  'test-orders': {
    text: 'orders/create also fires for test orders, for the till and for unpaid orders. Nothing is dropped: custom.test, custom.channel and custom.paymentStatus say which it is, so a destination can filter.',
  },
};
