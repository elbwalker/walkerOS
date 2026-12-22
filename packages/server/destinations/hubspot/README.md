<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-destination-hubspot

Server-side event delivery to HubSpot CRM with custom events and contact
updates.

[Documentation](https://www.walkeros.io/docs/destinations/server/hubspot) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-destination-hubspot)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/destinations/hubspot)

## Installation

```bash
npm install @walkeros/server-destination-hubspot
```

## Quick start

```json
{
  "version": 4,
  "flows": {
    "default": {
      "config": { "platform": "server" },
      "destinations": {
        "hubspot": {
          "package": "@walkeros/server-destination-hubspot",
          "config": {
            "consent": { "marketing": true },
            "mapping": {
              "*": {
                "*": {
                  "ignore": true
                }
              },
              "order": {
                "complete": {
                  "settings": {
                    "eventName": "order_complete"
                  }
                }
              }
            },
            "settings": {
              "accessToken": "$secret.HUBSPOT_ACCESS_TOKEN",
              "eventNamePrefix": "YOUR_EVENT_NAME_PREFIX"
            }
          }
        }
      }
    }
  }
}
```

It sends one event, the order complete as `<eventNamePrefix>order_complete`, and
ignores every other event, as HubSpot stores only events defined in the account:
define `<eventNamePrefix>order_complete` first. An order without `user.email`
fails with `missing-input`.

This config waits for `marketing` consent and sends only the order complete as
`<eventNamePrefix>order_complete`, which you define in HubSpot first. It needs
`user.email`.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/server/hubspot**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
