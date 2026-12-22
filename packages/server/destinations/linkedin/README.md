<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/server-destination-linkedin

Server-side event delivery to LinkedIn's Conversions API for ad attribution.

[Documentation](https://www.walkeros.io/docs/destinations/server/linkedin)
&bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/server-destination-linkedin)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/server/destinations/linkedin)

## Installation

```bash
npm install @walkeros/server-destination-linkedin
```

## Quick start

```json
{
  "version": 4,
  "flows": {
    "default": {
      "config": {
        "platform": "server"
      },
      "destinations": {
        "linkedin": {
          "package": "@walkeros/server-destination-linkedin",
          "config": {
            "consent": {
              "marketing": true
            },
            "mapping": {
              "order": {
                "complete": {
                  "settings": {
                    "conversion": {
                      "map": {
                        "value": "data.value",
                        "currency": "data.currency"
                      }
                    }
                  }
                }
              }
            },
            "settings": {
              "accessToken": "$secret.LINKEDIN_ACCESS_TOKEN",
              "conversionRuleId": "12345678"
            }
          }
        }
      }
    }
  }
}
```

It sends the order complete as the conversion, which needs the event's
`user.email` or a mapped click ID.

The `consent` gate sends an event only once `marketing` consent is granted.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/server/linkedin**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
