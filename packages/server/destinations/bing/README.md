<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-destination-bing

Server-side event delivery to Microsoft Advertising (Bing) UET Conversions API
for enhanced conversion tracking.

[Documentation](https://www.walkeros.io/docs/destinations/server/bing) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-destination-bing)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/destinations/bing)

## Installation

```bash
npm install @walkeros/server-destination-bing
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
        "bing": {
          "package": "@walkeros/server-destination-bing",
          "config": {
            "consent": {
              "marketing": true
            },
            "mapping": {
              "page": {
                "view": {
                  "settings": {
                    "eventType": "pageLoad"
                  },
                  "data": {
                    "map": {
                      "userData": {
                        "map": {
                          "anonymousId": "user.device"
                        }
                      }
                    }
                  }
                }
              },
              "order": {
                "complete": {
                  "name": "purchase",
                  "data": {
                    "map": {
                      "customData": {
                        "map": {
                          "value": "data.value",
                          "currency": "data.currency",
                          "transactionId": "data.id"
                        }
                      },
                      "userData": {
                        "map": {
                          "anonymousId": "user.device"
                        }
                      }
                    }
                  }
                }
              }
            },
            "settings": {
              "accessToken": "$secret.BING_ACCESS_TOKEN",
              "tagId": "UET-12345"
            }
          }
        }
      }
    }
  }
}
```

It sends page views as `pageLoad` and orders as `purchase`, with the walkerOS
`user.device` as `anonymousId`: Microsoft needs one of seven identifiers, and
the IP is none of them.

The `consent` gate sends an event only once `marketing` consent is granted.

Behind Express, the visitor's IP and user agent arrive only through the source's
`ingest`, see
[ingest metadata](https://www.walkeros.io/docs/sources/server/express#ingest-metadata).

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/server/bing**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
