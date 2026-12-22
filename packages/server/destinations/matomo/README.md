<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-destination-matomo

Sends walkerOS events to Matomo's HTTP Tracking API from a server.

[Documentation](https://www.walkeros.io/docs/destinations/server/matomo) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-destination-matomo)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/destinations/matomo)

## Installation

```bash
npm install @walkeros/server-destination-matomo
```

## Quick start

```json
{
  "version": 4,
  "flows": {
    "default": {
      "config": { "platform": "server" },
      "destinations": {
        "matomo": {
          "package": "@walkeros/server-destination-matomo",
          "config": {
            "settings": {
              "url": "https://matomo.example.com/",
              "siteId": "1"
            },
            "consent": { "analytics": true }
          }
        }
      }
    }
  }
}
```

This config waits for `analytics` consent. A hit without a visitor ID,
`user.device` or both the visitor's IP and user agent counts as a visitor of its
own in Matomo; see
[Visitors](https://www.walkeros.io/docs/destinations/server/matomo#visitors).

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/server/matomo**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
