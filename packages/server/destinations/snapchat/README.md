<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-destination-snapchat

Server-side event delivery to Snapchat's Conversions API v3 for enhanced
conversion tracking, bypassing browser limitations and improving match quality
for ad optimization.

[Documentation](https://www.walkeros.io/docs/destinations/server/snapchat)
&bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-destination-snapchat)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/destinations/snapchat)

## Installation

```bash
npm install @walkeros/server-destination-snapchat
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
        "snapchat": {
          "package": "@walkeros/server-destination-snapchat",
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
              "page": {
                "view": {
                  "name": "PAGE_VIEW",
                  "data": {
                    "map": {
                      "user_data": {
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
                  "name": "PURCHASE",
                  "data": {
                    "map": {
                      "custom_data": {
                        "map": {
                          "value": "data.value",
                          "currency": "data.currency",
                          "order_id": "data.id"
                        }
                      },
                      "user_data": {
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
              "accessToken": "$secret.SNAPCHAT_ACCESS_TOKEN",
              "pixelId": "YOUR_PIXEL_ID"
            }
          }
        }
      }
    }
  }
}
```

It sends page views as `PAGE_VIEW` and orders as `PURCHASE`, with the walkerOS
`user.id` as the hashed `external_id`, and skips every other event, as Snapchat
refuses event names it does not define.

Behind Express, the visitor's IP and user agent arrive only through the source's
`ingest`, see
[ingest metadata](https://www.walkeros.io/docs/sources/server/express#ingest-metadata).

The `consent` gate sends an event only once `marketing` consent is granted.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/server/snapchat**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
