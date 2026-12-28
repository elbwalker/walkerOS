<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/web-destination-openai-ads

Sends page views, orders, leads and the visitor's consent to OpenAI Ads (ads in
ChatGPT) through OpenAI's Measurement Pixel in the browser.

[Documentation](https://www.walkeros.io/docs/destinations/web/openai-ads) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/web-destination-openai-ads)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/openai-ads)

## Installation

```bash
npm install @walkeros/web-destination-openai-ads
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
        "openai": {
          "package": "@walkeros/web-destination-openai-ads",
          "config": {
            "loadScript": true,
            "consent": { "marketing": true },
            "settings": {
              "pixelId": "px_abc123"
            }
          }
        }
      }
    }
  }
}
```

This quick start gates OpenAI Ads on the `marketing` consent key: the script
loads and events are sent only once `marketing` is granted. A revocation stops
sending and tells OpenAI's pixel to stop.

By default, OpenAI's own script reads email, phone and names from forms and the
page and sends them hashed, whatever your mapping holds: see
[What OpenAI's script reads by itself](https://www.walkeros.io/docs/destinations/web/openai-ads#what-openais-script-reads-by-itself).

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/web/openai-ads**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
