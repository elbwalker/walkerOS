<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-destination-criteo

Server-side event delivery to Criteo's Events API for retargeting.

[Documentation](https://www.walkeros.io/docs/destinations/server/criteo) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-destination-criteo)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/destinations/criteo)

## Installation

```bash
npm install @walkeros/server-destination-criteo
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
        "criteo": {
          "package": "@walkeros/server-destination-criteo",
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
                  "name": "viewPage",
                  "data": {
                    "map": {
                      "user_data": {
                        "map": {
                          "email": "user.email"
                        }
                      }
                    }
                  }
                }
              },
              "order": {
                "complete": {
                  "name": "trackTransaction",
                  "data": {
                    "map": {
                      "user_data": {
                        "map": {
                          "email": "user.email"
                        }
                      },
                      "id": "data.id",
                      "item": {
                        "loop": [
                          "nested",
                          {
                            "map": {
                              "id": "data.id",
                              "price": "data.price",
                              "quantity": {
                                "key": "data.quantity",
                                "value": 1
                              }
                            }
                          }
                        ]
                      }
                    }
                  }
                }
              }
            },
            "settings": {
              "partnerId": "12345",
              "callerId": "CALLER_ID"
            }
          }
        }
      }
    }
  }
}
```

It sends page views as `viewPage` and orders as `trackTransaction` with their
products, and skips every other event, as Criteo lists a closed set of event
names. Criteo addresses a visitor only by `mapped_user_id` (GUM) or email: this
quick start sends the hashed `user.email`, and Criteo refuses an event that has
neither.

The `consent` gate sends an event only once `marketing` consent is granted.

Behind Express, the visitor's IP and user agent arrive only through the source's
`ingest`, see
[ingest metadata](https://www.walkeros.io/docs/sources/server/express#ingest-metadata).

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/server/criteo**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
