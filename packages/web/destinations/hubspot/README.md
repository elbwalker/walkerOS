<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/web-destination-hubspot

Loads HubSpot's tracking code in the browser after the visitor's yes, and sends
page views, contacts and custom events to HubSpot.

[Documentation](https://www.walkeros.io/docs/destinations/web/hubspot) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/web-destination-hubspot)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/hubspot)

## Installation

```bash
npm install @walkeros/web-destination-hubspot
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
        "hubspot": {
          "package": "@walkeros/web-destination-hubspot",
          "config": {
            "loadScript": true,
            "consent": { "marketing": true },
            "settings": {
              "hubId": "12345678"
            }
          }
        }
      }
    }
  }
}
```

This quick start gates HubSpot on the `marketing` consent key: the script loads
only once `marketing` is granted, and HubSpot hears when the visitor withdraws.

Page views need no rule. A contact and a custom event each need one, because
HubSpot stores only the events your account defines.

With `loadScript: true`, HubSpot's reading of other forms on your site and the
pixels of the ad accounts connected in HubSpot stay out: see
[Moving from Google Tag Manager](https://www.walkeros.io/docs/destinations/web/hubspot#moving-from-google-tag-manager).

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/web/hubspot**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
