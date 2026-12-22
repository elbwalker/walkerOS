<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-destination-meta

Server-side event delivery to Meta's Conversions API. Customer information in
`user_data` (email, phone, name, date of birth, gender, city, state, zip code,
country, external ID) is normalized and SHA-256 hashed before it leaves your
server; the client IP, the user agent and the other parameters are sent as they
are.

[Documentation](https://www.walkeros.io/docs/destinations/server/meta-capi)
&bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-destination-meta)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/destinations/meta)

## Installation

```bash
npm install @walkeros/server-destination-meta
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
        "meta": {
          "package": "@walkeros/server-destination-meta",
          "config": {
            "consent": {
              "marketing": true
            },
            "mapping": {
              "page": {
                "view": {
                  "name": "PageView",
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
                  "name": "Purchase",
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
              "accessToken": "$secret.META_ACCESS_TOKEN",
              "pixelId": "1234567890"
            }
          }
        }
      }
    }
  }
}
```

It sends page views as `PageView` and orders as `Purchase`, with the walkerOS
`user.id` as the hashed `external_id`.

Behind Express, the visitor's IP and user agent arrive only through the source's
`ingest`, see
[ingest metadata](https://www.walkeros.io/docs/sources/server/express#ingest-metadata).

The `consent` gate sends an event only once `marketing` consent is granted.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/server/meta-capi**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
