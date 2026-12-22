<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/web-destination-amplitude

Product analytics, identity, revenue, and optional session replay, experiments,
and guides & surveys.

[Documentation](https://www.walkeros.io/docs/destinations/web/amplitude) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/web-destination-amplitude)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/amplitude)

## Installation

```bash
npm install @walkeros/web-destination-amplitude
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
        "amplitude": {
          "package": "@walkeros/web-destination-amplitude",
          "config": {
            "consent": { "analytics": true },
            "mapping": {
              "*": {
                "*": {
                  "settings": {
                    "identify": { "map": { "device": "user.device" } }
                  }
                }
              }
            },
            "settings": {
              "apiKey": "YOUR_AMPLITUDE_API_KEY"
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

## Plugins

With only `apiKey` and the analytics options, only Amplitude analytics starts.
Each plugin starts only from its own setting: `sessionReplay` starts Session
Replay, `experiment` with a `deploymentKey` starts Experiment, and `engagement`
starts Guides & Surveys, which loads its SDK from cdn.amplitude.com.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/web/amplitude**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
