<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/transformer-ga4

Decode Google Analytics 4 Measurement Protocol v2 hits into walkerOS events.

[Documentation](https://www.walkeros.io/docs/transformers/ga4) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/transformer-ga4) &bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/transformers/ga4)

## Installation

```bash
npm install @walkeros/transformer-ga4
```

## Quick start

Drop the transformer into a server source's `before` chain. gtag.js sends its
hits to `/g/collect`, so the source listens there:

```json
{
  "version": 4,
  "flows": {
    "default": {
      "config": { "platform": "server" },
      "sources": {
        "http": {
          "package": "@walkeros/server-source-express",
          "config": {
            "settings": { "paths": ["/g/collect"] },
            "ingest": {
              "map": {
                "url": { "key": "url" },
                "path": { "key": "path" },
                "method": { "key": "method" },
                "body": { "key": "body" }
              }
            }
          },
          "before": "ga4"
        }
      },
      "transformers": {
        "ga4": { "package": "@walkeros/transformer-ga4" }
      },
      "destinations": {
        "log": { "package": "@walkeros/destination-demo" }
      }
    }
  }
}
```

## Google helpers

The package also exports the Google helpers that the gtag, d8a and server GA4
destinations share: `normalizeEventName`, the Consent Mode resolver
(`resolveConsentMode` with `DEFAULT_CONSENT_MODE_MAPPING`), and
`toGoogleClientId` and `toGoogleSessionId`. Importing them does not bundle the
decoder.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/transformers/ga4**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
