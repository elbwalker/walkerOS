<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-destination-pinterest

Server-side event delivery to Pinterest's Conversions API for enhanced
conversion tracking, bypassing browser limitations for improved data quality.

[Documentation](https://www.walkeros.io/docs/destinations/server/pinterest)
&bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-destination-pinterest)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/destinations/pinterest)

## Installation

```bash
npm install @walkeros/server-destination-pinterest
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
        "pinterest": {
          "package": "@walkeros/server-destination-pinterest",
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
                  "name": "page_visit",
                  "data": {
                    "map": {
                      "user_data": {
                        "map": {
                          "external_id": {
                            "set": ["user.id"]
                          }
                        }
                      }
                    }
                  }
                }
              },
              "order": {
                "complete": {
                  "name": "checkout",
                  "data": {
                    "map": {
                      "custom_data": {
                        "map": {
                          "order_id": "data.id"
                        }
                      },
                      "user_data": {
                        "map": {
                          "external_id": {
                            "set": ["user.id"]
                          }
                        }
                      }
                    }
                  }
                }
              }
            },
            "settings": {
              "accessToken": "$secret.PINTEREST_ACCESS_TOKEN",
              "adAccountId": "123456789"
            }
          }
        }
      }
    }
  }
}
```

It sends page views as `page_visit` and orders as `checkout`, with the walkerOS
`user.id` as the hashed `external_id`, and skips every other event, as Pinterest
refuses event names it does not define.

Behind Express, the visitor's IP and user agent arrive only through the source's
`ingest`, see
[ingest metadata](https://www.walkeros.io/docs/sources/server/express#ingest-metadata).

The `consent` gate sends an event only once `marketing` consent is granted.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/server/pinterest**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
