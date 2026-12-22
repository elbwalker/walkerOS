<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-destination-customerio

Server-side event delivery to Customer.io for email, SMS, push, and in-app
messaging automation.

[Documentation](https://www.walkeros.io/docs/destinations/server/customerio)
&bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-destination-customerio)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/destinations/customerio)

## Installation

```bash
npm install @walkeros/server-destination-customerio
```

## Quick start

```json
{
  "version": 4,
  "flows": {
    "default": {
      "config": { "platform": "server" },
      "destinations": {
        "customerio": {
          "package": "@walkeros/server-destination-customerio",
          "config": {
            "settings": {
              "siteId": "YOUR_SITE_ID",
              "apiKey": "$secret.CUSTOMERIO_API_KEY"
            },
            "consent": { "marketing": true }
          }
        }
      }
    }
  }
}
```

This config waits for `marketing` consent. An event for a person Customer.io
does not know yet can add that person, who then counts toward your bill and can
receive messages.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/server/customerio**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
