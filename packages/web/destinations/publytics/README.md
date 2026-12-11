<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/web-destination-publytics

Cookieless, GDPR-friendly web analytics for publishers, with data hosted in
Europe.

[Documentation](https://www.walkeros.io/docs/destinations/web/publytics) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/web-destination-publytics)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/publytics)

## Installation

```bash
npm install @walkeros/web-destination-publytics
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
        "publytics": {
          "package": "@walkeros/web-destination-publytics",
          "config": {
            "loadScript": true,
            "consent": { "analytics": true },
            "settings": {
              "domain": "example.com/AbC123"
            }
          }
        }
      }
    }
  }
}
```

This quick start gates Publytics on the `analytics` consent key: the script
loads and events are sent only once `analytics` is granted, and a revocation
stops sending. Publytics sets no cookies, so you may not need consent; to send
without it, remove `consent` from `config`, see the docs.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/web/publytics**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
