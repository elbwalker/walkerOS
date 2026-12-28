<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/web-destination-twitter

Sends page views, orders and leads to X (Twitter) Ads through the X Pixel in the
browser.

[Documentation](https://www.walkeros.io/docs/destinations/web/twitter) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/web-destination-twitter)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/twitter)

## Installation

```bash
npm install @walkeros/web-destination-twitter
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
        "x": {
          "package": "@walkeros/web-destination-twitter",
          "config": {
            "loadScript": true,
            "consent": { "marketing": true },
            "settings": {
              "pixelId": "o8z6j"
            },
            "mapping": {
              "order": {
                "complete": {
                  "settings": {
                    "eventId": { "value": "tw-o8z6j-o8z21" },
                    "value": "data.value",
                    "currency": "data.currency"
                  },
                  "data": {
                    "map": { "conversion_id": "data.id" }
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

This quick start gates X on the `marketing` consent key: the script loads and
events are sent only once `marketing` is granted. A revocation stops sending.

Page views need no rule. X takes no event names, so every other event needs a
rule with the Event ID of its conversion in X's Events Manager.

The features by which X's script sends button clicks, `dataLayer` events and
form fields on its own are off, so a conversion that depended on them needs a
rule: see
[Moving from Google Tag Manager](https://www.walkeros.io/docs/destinations/web/twitter#moving-from-google-tag-manager).

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/web/twitter**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
