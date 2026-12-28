<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-destination-reddit

Server-side event delivery to Reddit's Conversions API v2.0 for enhanced
conversion tracking, bypassing browser limitations and improving match quality
for ad optimization.

[Documentation](https://www.walkeros.io/docs/destinations/server/reddit) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-destination-reddit)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/destinations/reddit)

## Installation

```bash
npm install @walkeros/server-destination-reddit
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
        "reddit": {
          "package": "@walkeros/server-destination-reddit",
          "config": {
            "consent": {
              "marketing": true
            },
            "mapping": {
              "page": {
                "view": {
                  "name": "PageVisit",
                  "data": {
                    "map": {
                      "user": {
                        "map": {
                          "external_id": "user.id"
                        }
                      }
                    }
                  }
                }
              },
              "order": {
                "complete": {
                  "name": "Purchase",
                  "data": {
                    "map": {
                      "event_metadata": {
                        "map": {
                          "conversion_id": "data.id",
                          "value_decimal": "data.value",
                          "currency": "data.currency"
                        }
                      },
                      "user": {
                        "map": {
                          "external_id": "user.id"
                        }
                      }
                    }
                  }
                }
              }
            },
            "settings": {
              "accessToken": "$secret.REDDIT_ACCESS_TOKEN",
              "pixelId": "a2_abcdef123456"
            }
          }
        }
      }
    }
  }
}
```

It sends page views as `PageVisit` and orders as `Purchase` with their value and
currency, both with the walkerOS `user.id` as the hashed `external_id`; every
other event goes out as `Custom` under its walkerOS name.

Behind Express, the visitor's IP and user agent arrive only through the source's
`ingest`, see
[ingest metadata](https://www.walkeros.io/docs/sources/server/express#ingest-metadata).

The `consent` gate sends an event only once `marketing` consent is granted.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/server/reddit**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
