import type { Hint } from '@walkeros/core';

export const hints: Hint.Hints = {
  snippet: {
    text: 'Paste this as a custom pixel in Shopify under Settings > Customer events, with the address of your walker.js, and set Permission to "Not required" only when every destination that needs consent has a consent rule: the flow then applies the visitor\'s choice itself. Without that rule data goes out before the visitor decides. The source reads the queue window.shopifyPixel that the snippet fills. Without it no event and no consent arrives, and one ERROR line says so. walker.js runs in a sandbox there: leave the browser, session and CMP sources out of this flow, they see the sandbox and not the shop.',
    code: [
      {
        lang: 'js',
        code: `const queue = (window.shopifyPixel = { init, browser, events: [] });
const push = (event) => queue.events.push(event);
analytics.subscribe('all_standard_events', push);
analytics.subscribe('all_custom_events', push);
api.customerPrivacy.subscribe('visitorConsentCollected', push);

const script = document.createElement('script');
script.src = 'https://YOUR-CDN/walker.js';
script.async = true;
document.head.appendChild(script);`,
      },
    ],
  },
  consent: {
    text: "The source reports the visitor's choice in Shopify to the flow, at page load and on every change: analyticsProcessingAllowed to analytics, preferencesProcessingAllowed to functional, marketingAllowed and saleOfDataAllowed to marketing. Two keys on one group: any denial denies. A key Shopify does not send as true is denied. Set consent on each destination, events a visitor denied wait there and go out once if a later choice allows them.",
    code: [
      {
        lang: 'json',
        code: JSON.stringify(
          {
            sources: {
              shopify: { package: '@walkeros/web-source-shopify' },
            },
            destinations: {
              api: {
                package: '@walkeros/web-destination-api',
                config: {
                  consent: { analytics: true, marketing: true },
                  settings: { url: 'https://collect.example.com/collect' },
                },
              },
            },
          },
          null,
          2,
        ),
      },
    ],
  },
  mapping: {
    text: "An event without a rule goes out as shopify <Shopify's name> with the checkout id, and the shop's own event with its customData. A rule in settings.mapping changes that per Shopify event name: extend adds to the default rule, a rule without extend or remove replaces it, ignore: true drops the event. A value is a path in Shopify's event, where nulls are gone and a gid://shopify/Product/101 is just 101. Ready beside Shopify's own fields: data.checkout.coupon, data.checkout.money.discount (the discount on the whole order), data.checkout.money.shipping (after its discounts) and money.price on every cart and checkout line (one unit after the line's own discounts).",
    code: [
      {
        lang: 'json',
        code: JSON.stringify(
          {
            mapping: {
              checkout_completed: {
                extend: { policy: { 'user.email': 'data.checkout.email' } },
              },
              'my_store:size_guide': {
                name: 'guide open',
                data: 'customData',
              },
              checkout_address_info_submitted: { ignore: true },
            },
          },
          null,
          2,
        ),
      },
    ],
  },
  'personal-data': {
    text: "By default an event carries the customer id (user.id) and Shopify's client id (user.device), but no email, phone, name or address field and nothing typed into a rejected field. A rule in settings.mapping adds what you name. Three things are passed on as they are and can hold personal data: the search term; everything the shop puts into the customData of its own events, which a visitor can also send from the browser console; and page addresses with their query, so a link with ?email= reaches source.url. Only checkout and order pages lose their query, since it holds an access key.",
  },
  order: {
    text: 'order complete gets its event id from the order id. The webhook of the same order, decoded by @walkeros/server-transformer-shopify, carries the same one. Every checkout event carries the checkout token as data.id, the order as data.checkoutId.',
  },
};
