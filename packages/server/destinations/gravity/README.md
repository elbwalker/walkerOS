<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-destination-gravity

Server-side conversions to the [Gravity](https://trygravity.com) Conversions API
(ads in AI assistants), with hashed email, phone and names, the Gravity pixel's
user data and click parameters, and deduplication on the event id.

[Documentation](https://www.walkeros.io/docs/destinations/server/gravity) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-destination-gravity)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/destinations/gravity)

## Installation

```bash
npm install @walkeros/server-destination-gravity
```

## Quick start

```json
{
  "version": 4,
  "flows": {
    "default": {
      "config": {
        "platform": "server"
      },
      "destinations": {
        "gravity": {
          "package": "@walkeros/server-destination-gravity",
          "config": {
            "consent": {
              "marketing": true
            },
            "mapping": {
              "order": {
                "complete": {
                  "name": "Purchase",
                  "data": {
                    "map": {
                      "value": "data.total",
                      "currency": "data.currency",
                      "order_id": "data.id",
                      "external_id": "user.id"
                    }
                  }
                }
              }
            },
            "settings": {
              "apiKey": "$secret.GRAVITY_API_KEY"
            }
          }
        }
      }
    }
  }
}
```

It sends orders as `Purchase` with their total, currency and ID, and the
walkerOS `user.id` as `external_id`; every other event goes out under its
walkerOS name.

Behind Express, the visitor's IP and user agent arrive only through the source's
`ingest`, see
[ingest metadata](https://www.walkeros.io/docs/sources/server/express#ingest-metadata).

The `consent` gate sends an event only once `marketing` consent is granted.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/server/gravity**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
