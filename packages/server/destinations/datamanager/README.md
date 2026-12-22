<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-destination-datamanager

Server-side event ingestion via the Google Data Manager API to Google Ads and
Google Analytics 4.

[Documentation](https://www.walkeros.io/docs/destinations/server/datamanager)
&bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-destination-datamanager)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/destinations/datamanager)

## Installation

```bash
npm install @walkeros/server-destination-datamanager
```

## Quick start

```json
{
  "version": 4,
  "flows": {
    "default": {
      "config": { "platform": "server" },
      "destinations": {
        "datamanager": {
          "package": "@walkeros/server-destination-datamanager",
          "config": {
            "consent": {
              "marketing": true
            },
            "mapping": {
              "*": {
                "*": {
                  "ignore": true
                }
              },
              "order": {
                "complete": {
                  "data": {
                    "map": {
                      "transactionId": "data.id"
                    }
                  }
                }
              }
            },
            "settings": {
              "destinations": [
                {
                  "operatingAccount": {
                    "accountId": "1234567890",
                    "accountType": "GOOGLE_ADS"
                  },
                  "productDestinationId": "987654321"
                }
              ]
            }
          }
        }
      }
    }
  }
}
```

A Google Ads destination needs a `transactionId`: this quick start maps the
order ID (`data.id`) and ignores every other event. For an order that the Google
tag also reports, map the order ID the tag sends, so Google can deduplicate the
two.

Behind Express, the visitor's IP and user agent arrive only through the source's
`ingest`, see
[ingest metadata](https://www.walkeros.io/docs/sources/server/express#ingest-metadata).

## Google Analytics events

With a Google Analytics entry, an event goes out with a snake-case event name,
the client and session IDs converted from `user.device` and `user.session`, and
the user ID from `user.id`, each unless you set or map another value. Every
event carries the ad consent fields from the `como` setting, like the gtag
destination; see
[Google Analytics events](https://www.walkeros.io/docs/destinations/server/datamanager#google-analytics-events).

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/server/datamanager**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
