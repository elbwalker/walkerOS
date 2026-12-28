<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/web-destination-reddit

Sends page visits, leads, sign-ups and orders to Reddit Ads through the Reddit
Pixel in the browser.

[Documentation](https://www.walkeros.io/docs/destinations/web/reddit) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/web-destination-reddit)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/reddit)

## Installation

```bash
npm install @walkeros/web-destination-reddit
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
        "reddit": {
          "package": "@walkeros/web-destination-reddit",
          "config": {
            "loadScript": true,
            "consent": { "marketing": true },
            "settings": {
              "pixelId": "a2_abcdef123456"
            },
            "mapping": {
              "page": { "view": { "name": "PageVisit" } },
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
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}
```

This quick start gates Reddit on the `marketing` consent key: the script loads
and events are sent only once `marketing` is granted. A revocation stops sending
and deletes the pixel's cookies.

The `name` of a rule is one of Reddit's eight event names. Every other event is
sent as a custom event under its walkerOS name. The
[server destination](https://www.walkeros.io/docs/destinations/server/reddit)
takes the same rules.

The features by which Reddit's script searches the page for emails and phone
numbers, and sends events set up in the Reddit account, are off. A conversion
that depended on them needs a rule: see
[Moving from Google Tag Manager](https://www.walkeros.io/docs/destinations/web/reddit#moving-from-google-tag-manager).

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/web/reddit**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
