<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/web-destination-clarity

Session replays, heatmaps, and behavioural insights.

[Documentation](https://www.walkeros.io/docs/destinations/web/clarity) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/web-destination-clarity)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/clarity)

## Installation

```bash
npm install @walkeros/web-destination-clarity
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
        "clarity": {
          "package": "@walkeros/web-destination-clarity",
          "config": {
            "consent": { "analytics": true },
            "settings": {
              "apiKey": "YOUR_PROJECT_ID",
              "consent": {
                "analytics": "analytics_Storage",
                "marketing": "ad_Storage"
              }
            }
          }
        }
      }
    }
  }
}
```

This quick start waits for `analytics` consent: the destination sends nothing
until it is granted. `settings.consent` only passes the consent state on to
Clarity.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/web/clarity**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
