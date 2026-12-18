<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/web-destination-pinterest

Conversion tracking, enhanced matching, and dynamic retargeting via the
Pinterest Tag.

[Documentation](https://www.walkeros.io/docs/destinations/web/pinterest) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/web-destination-pinterest)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/pinterest)

## Installation

```bash
npm install @walkeros/web-destination-pinterest
```

## Quick start

```json
{
  "version": 4,
  "flows": {
    "default": {
      "config": {
        "platform": "web"
      },
      "destinations": {
        "pinterest": {
          "package": "@walkeros/web-destination-pinterest",
          "config": {
            "mapping": {
              "*": {
                "*": {
                  "ignore": true
                }
              },
              "order": {
                "complete": {
                  "name": "checkout",
                  "data": {
                    "map": {
                      "value": "data.value",
                      "currency": "data.currency",
                      "order_id": "data.id"
                    }
                  }
                }
              }
            },
            "settings": {
              "apiKey": "2612345678901"
            }
          }
        }
      }
    }
  }
}
```

Init sends the page visit; the order complete goes as `checkout` with its value,
currency and order ID, and every other event is ignored.

This quick start sets no consent, so the Pinterest Tag loads and receives the
page visit and orders without consent, and a revocation changes nothing: add
`consent: { marketing: true }` to `config` before you go live, see the docs.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/web/pinterest**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
