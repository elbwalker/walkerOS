<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-destination-piwikpro

Server-side delivery of walkerOS events to the Piwik PRO Tracking API. It uses
the same mapping format as the Piwik PRO web destination: `rule.name` is a Piwik
PRO JavaScript method such as `trackEvent` or `ecommerceOrder`. A web mapping
that uses the 13 portable methods produces the same hits on the server, sent as
one bulk request per batch. Browser-only commands such as `setUserId` fail the
push with `missing-input`; ignore those events in the server mapping with
`ignore: true`.

[Documentation](https://www.walkeros.io/docs/destinations/server/piwikpro)
&bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-destination-piwikpro)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/destinations/piwikpro)

## Installation

```bash
npm install @walkeros/server-destination-piwikpro
```

## Quick start

```json
{
  "version": 4,
  "flows": {
    "default": {
      "config": { "platform": "server" },
      "destinations": {
        "piwikpro": {
          "package": "@walkeros/server-destination-piwikpro",
          "config": {
            "settings": {
              "url": "https://your_account_name.piwik.pro/",
              "appId": "XXX-XXX-XXX-XXX-XXX"
            },
            "consent": { "analytics": true }
          }
        }
      }
    }
  }
}
```

This config waits for `analytics` consent. It sends no IP address or user agent
until you map `ip` and `userAgent` from your server source's request data
(`ingest.ip`, `ingest.userAgent`); see the
[ingest prerequisite](https://www.walkeros.io/docs/destinations/server/piwikpro#ingest-prerequisite).
Add `"batch": { "size": 100, "wait": 1000 }` to the destination's `config` to
send each flushed batch as one bulk request.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/server/piwikpro**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
