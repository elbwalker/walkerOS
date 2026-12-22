<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/web-destination-posthog

Product analytics, session replay, feature flags, and surveys.

[Documentation](https://www.walkeros.io/docs/destinations/web/posthog) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/web-destination-posthog)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/posthog)

## Installation

```bash
npm install @walkeros/web-destination-posthog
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
        "posthog": {
          "package": "@walkeros/web-destination-posthog",
          "config": {
            "consent": { "analytics": true },
            "mapping": { "page": { "view": { "name": "$pageview" } } },
            "settings": {
              "apiKey": "phc_YOUR_PROJECT_API_KEY"
            }
          }
        }
      }
    }
  }
}
```

This quick start waits for `analytics` consent: the destination sends nothing
until it is granted.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/web/posthog**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
