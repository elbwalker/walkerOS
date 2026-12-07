---
'@walkeros/core': patch
'@walkeros/cli': patch
'@walkeros/transformer-ga4': patch
'@walkeros/explorer': patch
'@walkeros/mcp-source-browser': patch
'@walkeros/server-destination-amplitude': patch
'@walkeros/server-destination-api': patch
'@walkeros/server-destination-aws': patch
'@walkeros/server-destination-bing': patch
'@walkeros/server-destination-criteo': patch
'@walkeros/server-destination-customerio': patch
'@walkeros/server-destination-datamanager': patch
'@walkeros/server-destination-file': patch
'@walkeros/server-destination-ga4': patch
'@walkeros/server-destination-gcp': patch
'@walkeros/server-destination-gravity': patch
'@walkeros/server-destination-hubspot': patch
'@walkeros/server-destination-klaviyo': patch
'@walkeros/server-destination-linkedin': patch
'@walkeros/server-destination-matomo': patch
'@walkeros/server-destination-meta': patch
'@walkeros/server-destination-mixpanel': patch
'@walkeros/server-destination-mparticle': patch
'@walkeros/server-destination-openai-ads': patch
'@walkeros/server-destination-pinterest': patch
'@walkeros/server-destination-posthog': patch
'@walkeros/server-destination-reddit': patch
'@walkeros/server-destination-redis': patch
'@walkeros/server-destination-reditus': patch
'@walkeros/server-destination-rudderstack': patch
'@walkeros/server-destination-segment': patch
'@walkeros/server-destination-slack': patch
'@walkeros/server-destination-snapchat': patch
'@walkeros/server-destination-sqlite': patch
'@walkeros/server-destination-tiktok': patch
'@walkeros/server-destination-twitter': patch
'@walkeros/server-source-aws': patch
'@walkeros/server-source-express': patch
'@walkeros/server-source-fetch': patch
'@walkeros/server-source-gcp': patch
'@walkeros/source-demo': patch
'@walkeros/web-destination-amplitude': patch
'@walkeros/web-destination-api': patch
'@walkeros/web-destination-clarity': patch
'@walkeros/web-destination-fullstory': patch
'@walkeros/web-destination-gtag': patch
'@walkeros/web-destination-heap': patch
'@walkeros/web-destination-hotjar': patch
'@walkeros/web-destination-linkedin': patch
'@walkeros/web-destination-meta': patch
'@walkeros/web-destination-mixpanel': patch
'@walkeros/web-destination-optimizely': patch
'@walkeros/web-destination-pinterest': patch
'@walkeros/web-destination-posthog': patch
'@walkeros/web-destination-segment': patch
'@walkeros/web-destination-snowplow': patch
'@walkeros/web-destination-tiktok': patch
'@walkeros/web-source-browser': patch
'@walkeros/web-source-datalayer': patch
---

The standard events now have one source: the default contracts, and every
example and default mapping uses their names and keys. Renames ship without
aliases.

`@walkeros/core`:

- The seven default contracts (`default`, `ecommerce`, `leadgen`, `saas`,
  `publisher`, `travel` and `app`, each industry contract extending `default`)
  ship in core as `defaultContracts`.
- `getEvent(name)` returns the first example of that event in
  `defaultContracts`. For a contract event, `data` and `nested` are empty when
  the example leaves them out; every other part comes from `createEvent`, as
  before. A name no contract knows still gives the generic event under that
  name. The output changes for many names, so tests that pin a `getEvent` result
  may need new values.
- `getEvent` no longer takes `name` in its props; the name is the first
  argument.
- `StandardEventName` covers every event of the default contracts.
- Core's type declarations are larger, because the event names come from the
  contract files.
- The `User` type and schema now name `firstName` and `lastName`.
- `getEvent('session start', { timestamp })` no longer moves `data.start` with
  the timestamp (it is fixed at 1700000000000), and its `user` lost `id`,
  `hash`, `email`, address, browser and device-type fields.
  `getEvent('product visible')` lost `promo` and gained `currency`.

`@walkeros/cli`:

- The contract files moved from `@walkeros/cli/examples/contracts/*.json` to
  `defaultContracts` in `@walkeros/core`; import them from there.
- The `flow-complete` example renames `product impression` to `product visible`
  (contract and mapping key `product.visible`).

`@walkeros/transformer-ga4` default mapping:

- `begin_checkout`: `order start` → `checkout start`
- `add_shipping_info`: `order shipping` → `checkout shipping`; key `tier` →
  `shippingMethod`
- `add_payment_info`: `order payment` → `checkout payment`; key `type` →
  `paymentMethod`
- `view_promotion`: `promotion view` → `promotion visible`
- `select_content`: `content select` → `content click`
- `scroll`: `page scroll` → `page read`
- `login`: `session login` → `user login`
- `sign_up`: `session signup` → `user signup`
- `generate_lead`: `lead generate` → `lead submit`; adds `source` (from
  `lead_source`)
- `page_view`: `id` is the path of `dl` (was the full URL; a `dl` that is no
  absolute URL gives no `id`); adds `domain`, `search`, `hash`
- `select_item` (`product click`): `list_name` → `list`; `list_id` is dropped
  (each nested item keeps `listId`); adds `id`, `name`, `price` from the first
  item
- `view_item`, `add_to_cart`, `remove_from_cart`, `add_to_wishlist`: add `id`,
  `name`, `price`, `quantity`, `category`, `brand`, `variant` from the first
  item
- `video_start`, `video_progress`, `video_complete`: key `current` → `position`;
  add `url`, `provider`
- every event with a value: `currency` now also reads gtag.js's `cu` (it was
  never decoded before)
- nested `product` items: `list_name` → `list`, `list_id` → `listId`,
  `list_position` (0-based) → `position` (1-based), `location_id` →
  `locationId`, `creative_name` → `creativeName`, `creative_slot` →
  `creativeSlot`, `promotion_id` → `promotionId`, `promotion_name` →
  `promotionName`, `category2` to `category5` → `categories` (array, with
  `category` first)

A hit with neither `ep.currency` nor `cu` still carries no `currency`.

`@walkeros/server-destination-openai-ads`: the `order complete` rule's `amount`
reads `data.total`, else `data.value` (it read `data.total` only).

Renamed step example exports:

- `@walkeros/web-destination-tiktok`: `userRegisterCompleteRegistration` →
  `userSignupCompleteRegistration`
- `@walkeros/web-destination-linkedin`: `demoRequestLead` → `leadSubmitDemo`
- `@walkeros/server-destination-klaviyo`: `noIdentityNewsletterSignup` →
  `noIdentityNewsletterSubscribe`
- `@walkeros/web-destination-segment`: `profileUpdateTraitsOnly` →
  `userIdentifyTraitsOnly`
- `@walkeros/web-destination-mixpanel`: `profileUpdateAllPeopleOperations` →
  `userIdentifyAllPeopleOperations`
- `@walkeros/web-destination-posthog`: `profileUpdateSetPersonProperties` →
  `userIdentifySetPersonProperties`
- `@walkeros/web-destination-optimizely`: `missingUserOnProfileUpdate` →
  `missingUserOnIdentify`

`@walkeros/server-destination-datamanager`: the `userData` setting's description
reads the phone from `user.phone` (was `data.phone`).

`@walkeros/explorer`: the hero and article teaser demos tag a `promotion` entity
(`promotion visible`, `promotion click`).

Every other package listed: its examples use the standard event names and keys,
for example `user signup` (was `user register`), `lead submit` with
`type: 'demo'` (was `demo request`), `meeting book` (was `demo booked`),
`user identify` (was `user update` or `profile update`), `page view` with the
path as `id`, `value` and `currency` on money events, and personal data under
`user`.
