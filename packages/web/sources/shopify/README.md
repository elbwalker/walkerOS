<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/web-source-shopify

Turns the customer events of a Shopify shop into walkerOS events, from the page
view to the order, and reports the visitor's consent. It runs in a Shopify
custom pixel.

[Documentation](https://www.walkeros.io/docs/sources/web/shopify) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/web-source-shopify) &bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/web/sources/shopify)

## Installation

```bash
npm install @walkeros/web-source-shopify
```

## Quick start

Paste this as a custom pixel in Shopify under Settings > Customer events, with
the address of your walker.js. Set Permission to "Not required" only when every
destination that needs consent has a `consent` rule, as below: the flow then
applies the visitor's choice itself. Without that rule data goes out before the
visitor decides.

```js
const queue = (window.shopifyPixel = { init, browser, events: [] });
const push = (event) => queue.events.push(event);
analytics.subscribe('all_standard_events', push);
analytics.subscribe('all_custom_events', push);
api.customerPrivacy.subscribe('visitorConsentCollected', push);

const script = document.createElement('script');
script.src = 'https://YOUR-CDN/walker.js';
script.async = true;
document.head.appendChild(script);
```

The flow behind that walker.js:

```json
{
  "sources": {
    "shopify": { "package": "@walkeros/web-source-shopify" }
  },
  "destinations": {
    "api": {
      "package": "@walkeros/web-destination-api",
      "config": {
        "consent": { "analytics": true, "marketing": true },
        "settings": { "url": "https://collect.example.com/collect" }
      }
    }
  }
}
```

| Setting       | Meaning                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `categoryMap` | Shopify's consent keys to walkerOS consent groups, merged over the defaults. With two keys on one group any denial denies |
| `mapping`     | Changes to the default rules by Shopify event name, `*` for every event without one                                       |

By default an event carries the customer id and Shopify's client id, but no
email, phone, name or address field. Three things are passed on as they are and
can hold personal data:

- the search term,
- the `customData` of the shop's own events,
- page addresses with their query, so a link with `?email=` reaches
  `source.url`. Only checkout and order pages lose their query.

A rule in `mapping` adds more:

```json
{
  "mapping": {
    "checkout_completed": {
      "extend": { "policy": { "user.email": "data.checkout.email" } }
    },
    "my_store:size_guide": { "name": "guide open", "data": "customData" },
    "checkout_address_info_submitted": { "ignore": true }
  }
}
```

## Documentation

The events and their keys, consent, and how the order meets its webhook live in
the docs: **https://www.walkeros.io/docs/sources/web/shopify**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
