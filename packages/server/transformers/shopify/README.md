<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-transformer-shopify

Turns Shopify webhooks into walkerOS events. It checks the signature of a
delivery and decodes it in the `before` chain of any HTTP source: a new order
becomes `order complete`, a refund `order refund`, and any other topic
`shopify <topic>`.

[Documentation](https://www.walkeros.io/docs/transformers/shopify) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-transformer-shopify)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/transformers/shopify)

## Installation

```bash
npm install @walkeros/server-transformer-shopify
```

## Quick start

```json
{
  "sources": {
    "http": {
      "package": "@walkeros/server-source-express",
      "config": {
        "async": { "POST": false },
        "settings": { "paths": ["/collect", "/shopify"] },
        "ingest": {
          "map": {
            "headers": { "key": "headers" },
            "rawBody": { "key": "rawBody" }
          }
        }
      },
      "before": {
        "match": {
          "key": "ingest.headers.x-shopify-topic",
          "operator": "exists",
          "value": ""
        },
        "next": "shopify"
      }
    }
  },
  "transformers": {
    "shopify": {
      "package": "@walkeros/server-transformer-shopify",
      "config": { "settings": { "secret": "$secret.SHOPIFY_WEBHOOK_SECRET" } }
    }
  }
}
```

The source must map `headers` and `rawBody` into `ingest`, since the signature
covers the body exactly as received. `async: { "POST": false }` makes the source
answer after delivery, so Shopify sends an order again when a destination
failed. It then arrives with the same event id.

| Setting   | Meaning                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------- |
| `secret`  | The secret Shopify signs with, or a list while it is rotated. Required, the flow stops without it |
| `mapping` | Changes to the default rules by topic, `*` for every topic without one                            |

A request with a wrong or missing signature is answered with 401. Amounts are
what the buyer paid, in the buyer's currency. By default an event carries the
customer id and nothing else about the person; a rule in `mapping` adds more:

```json
{
  "mapping": {
    "orders/create": { "extend": { "policy": { "user.email": "email" } } },
    "draft_orders/create": {
      "name": "quote create",
      "data": { "map": { "id": "id", "status": "status" } }
    },
    "carts/update": { "ignore": true }
  }
}
```

## Documentation

The events and their keys, the answers Shopify gets, and how to join an order to
its visitor live in the docs:
**https://www.walkeros.io/docs/transformers/shopify**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
