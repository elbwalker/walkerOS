<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/web-destination-bing

Sends page views, conversions with revenue, enhanced conversions and the consent
signal to Microsoft Ads through Microsoft's UET tag in the browser.

[Documentation](https://www.walkeros.io/docs/destinations/web/bing) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/web-destination-bing)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/bing)

## Installation

```bash
npm install @walkeros/web-destination-bing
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
        "bing": {
          "package": "@walkeros/web-destination-bing",
          "config": {
            "loadScript": true,
            "consent": { "marketing": true },
            "settings": {
              "tagId": "12345678"
            }
          }
        }
      }
    }
  }
}
```

This quick start gates Microsoft Ads on the `marketing` consent key: the script
loads and events are sent only once `marketing` is granted. A revocation stops
sending and tells Microsoft's tag `denied`.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/web/bing**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
