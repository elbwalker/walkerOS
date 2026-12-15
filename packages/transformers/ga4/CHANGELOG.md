# @walkeros/transformer-ga4

## 4.11.0

### Patch Changes

- a2a4208: `@walkeros/transformer-ga4` now exports Google's helpers:
  `normalizeEventName`, the Consent Mode resolver with its default map, and
  `toGoogleClientId` and `toGoogleSessionId`, which turn walkerOS device and
  session IDs into Google's client and session ID formats with one documented
  hash. Importing them does not bundle the decoder. `@walkeros/web-core` no
  longer exports `ConsentMapping`, `ConsentModeValue`,
  `DEFAULT_CONSENT_MODE_MAPPING`, `consentModeParameters` and
  `resolveConsentMode`: import them from `@walkeros/transformer-ga4`.
- 275f454: The GA4 transformer is described as a decoder of GA4 hits sent by
  gtag.js (`/g/collect`), and the gtag destination's `transport_url` and
  `scriptSrc` descriptions show an origin and both first-party serving paths.
- Updated dependencies [a6950ee]
  - @walkeros/core@4.11.0

## 4.10.1

### Patch Changes

- b379c81: The standard events now have one source: the default contracts, and
  every example and default mapping uses their names and keys. Renames ship
  without aliases.

  `@walkeros/core`:
  - The seven default contracts (`default`, `ecommerce`, `leadgen`, `saas`,
    `publisher`, `travel` and `app`, each industry contract extending `default`)
    ship in core as `defaultContracts`.
  - `getEvent(name)` returns the first example of that event in
    `defaultContracts`. For a contract event, `data` and `nested` are empty when
    the example leaves them out; every other part comes from `createEvent`, as
    before. A name no contract knows still gives the generic event under that
    name. The output changes for many names, so tests that pin a `getEvent`
    result may need new values.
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
  - The `flow-complete` example renames `product impression` to
    `product visible` (contract and mapping key `product.visible`).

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
  - `video_start`, `video_progress`, `video_complete`: key `current` →
    `position`; add `url`, `provider`
  - every event with a value: `currency` now also reads gtag.js's `cu` (it was
    never decoded before)
  - nested `product` items: `list_name` → `list`, `list_id` → `listId`,
    `list_position` (0-based) → `position` (1-based), `location_id` →
    `locationId`, `creative_name` → `creativeName`, `creative_slot` →
    `creativeSlot`, `promotion_id` → `promotionId`, `promotion_name` →
    `promotionName`, `category2` to `category5` → `categories` (array, with
    `category` first)

  A hit with neither `ep.currency` nor `cu` still carries no `currency`.

  `@walkeros/server-destination-openai-ads`: the `order complete` rule's
  `amount` reads `data.total`, else `data.value` (it read `data.total` only).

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

  `@walkeros/server-destination-datamanager`: the `userData` setting's
  description reads the phone from `user.phone` (was `data.phone`).

  `@walkeros/explorer`: the hero and article teaser demos tag a `promotion`
  entity (`promotion visible`, `promotion click`).

  Every other package listed: its examples use the standard event names and
  keys, for example `user signup` (was `user register`), `lead submit` with
  `type: 'demo'` (was `demo request`), `meeting book` (was `demo booked`),
  `user identify` (was `user update` or `profile update`), `page view` with the
  path as `id`, `value` and `currency` on money events, and personal data under
  `user`.

- Updated dependencies [6c1fe92]
- Updated dependencies [b379c81]
- Updated dependencies [b379c81]
  - @walkeros/core@4.10.1

## 4.10.0

### Patch Changes

- Updated dependencies [61030f8]
- Updated dependencies [527c632]
- Updated dependencies [0af174a]
- Updated dependencies [61030f8]
- Updated dependencies [61030f8]
- Updated dependencies [777c48d]
- Updated dependencies [777c48d]
- Updated dependencies [6d59900]
- Updated dependencies [6d59900]
- Updated dependencies [e3744e4]
- Updated dependencies [28df061]
- Updated dependencies [ffd9795]
- Updated dependencies [425c9b0]
- Updated dependencies [777c48d]
- Updated dependencies [f1745d7]
  - @walkeros/core@4.10.0

## 4.9.0

### Patch Changes

- 5313635: The GA4, bot and fingerprint hints now say that a `config.ingest`
  without the `map` operator is rejected by `walkeros validate` and logged at
  runtime, and that a missing fingerprint salt stops the flow. The GA4 `mapping`
  description names the mapping features a GA4 rule does not run. The validate
  hints say the step must be wired into a chain.
- Updated dependencies [a67546d]
- Updated dependencies [1306d8a]
- Updated dependencies [34fd225]
- Updated dependencies [5313635]
- Updated dependencies [1306d8a]
- Updated dependencies [fa46337]
- Updated dependencies [5313635]
- Updated dependencies [5313635]
- Updated dependencies [5313635]
- Updated dependencies [5313635]
- Updated dependencies [34fd225]
- Updated dependencies [fa46337]
- Updated dependencies [1306d8a]
- Updated dependencies [5313635]
  - @walkeros/core@4.9.0

## 4.8.2

### Patch Changes

- 7e5fc27: A request with more events than `settings.maxEvents` is dropped whole
  and now writes an ERROR line, no longer a WARN, because those events are lost.
  Raise `maxEvents` if your own server-to-server calls send larger batches.
- 2374f54: An event without a GA4 request in its ingest now fails with
  `missing-input` instead of being dropped at debug level, so a source missing
  `config.ingest` shows as an error. A request that cannot be decoded fails the
  event with code `transformer`.
- 4100ede: GA4 `purchase` and `refund` hits now decode the order amount into
  `data.value` instead of `data.total`, matching the standard `order complete`
  event. A mapping that reads `data.total` from these events must read
  `data.value` now.
- Updated dependencies [2374f54]
- Updated dependencies [7e5fc27]
- Updated dependencies [2374f54]
- Updated dependencies [964590a]
- Updated dependencies [4100ede]
- Updated dependencies [2374f54]
- Updated dependencies [2374f54]
- Updated dependencies [15eb7b2]
- Updated dependencies [33a2779]
- Updated dependencies [33a2779]
  - @walkeros/core@4.8.2

## 4.8.1

### Patch Changes

- Updated dependencies [1062e99]
  - @walkeros/core@4.8.1

## 4.8.0

### Patch Changes

- Updated dependencies [7132619]
- Updated dependencies [5593d7b]
- Updated dependencies [421233d]
  - @walkeros/core@4.8.0

## 4.7.2

### Patch Changes

- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
- Updated dependencies [ff23953]
- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
  - @walkeros/core@4.7.2

## 4.7.1

### Patch Changes

- Updated dependencies [0635330]
- Updated dependencies [91e9aeb]
  - @walkeros/core@4.7.1

## 4.7.0

### Minor Changes

- 74821ed: The express source passes non-JSON `text/plain` bodies, such as
  batched gtag hits, to `ingest.body` instead of failing with 400.
  `@walkeros/transformer-ga4` gives each decoded event its own stable id, caps
  one request at `settings.maxEvents` (default 100), validates
  `settings.mapping` rules, and its wiring hint sets `paths: ["/g/collect"]`.
- 74821ed: Decoded GA4 events and dataLayer events now carry `source.url` and
  `source.referrer`, so conversion APIs such as Meta and Piwik PRO send them;
  Piwik PRO now also sends GA4 events it skipped. Fingerprint hashes of these
  events change once. GA4 `timestamp` is the receive time, and
  `globals.language`/`globals.screen` moved to
  `user.language`/`user.screenSize`.

### Patch Changes

- Updated dependencies [74821ed]
- Updated dependencies [06b498a]
- Updated dependencies [74821ed]
- Updated dependencies [64b06de]
- Updated dependencies [4b4937f]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [06b498a]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [e860006]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [4f89234]
  - @walkeros/core@4.7.0

## 4.6.1

### Patch Changes

- @walkeros/core@4.6.1

## 4.6.0

### Patch Changes

- @walkeros/core@4.6.0

## 4.5.0

### Patch Changes

- Updated dependencies [63845bb]
- Updated dependencies [79cdcb0]
- Updated dependencies [756b571]
  - @walkeros/core@4.5.0

## 4.4.0

### Patch Changes

- Updated dependencies [6c89afb]
- Updated dependencies [393b942]
- Updated dependencies [034b1de]
- Updated dependencies [d00e2bd]
  - @walkeros/core@4.4.0

## 4.3.2

### Patch Changes

- @walkeros/core@4.3.2

## 4.3.1

### Patch Changes

- Updated dependencies [f2030ab]
- Updated dependencies [2d6ab82]
  - @walkeros/core@4.3.1

## 4.3.0

### Patch Changes

- Updated dependencies [e01036e]
- Updated dependencies [e01036e]
- Updated dependencies [98801c9]
- Updated dependencies [f8408fd]
- Updated dependencies [907eed0]
- Updated dependencies [9506e3e]
  - @walkeros/core@4.3.0

## 4.2.1

### Patch Changes

- Updated dependencies [5cbcd23]
- Updated dependencies [31c6858]
- Updated dependencies [d1b41ca]
- Updated dependencies [0a8a08b]
- Updated dependencies [8afb7cc]
  - @walkeros/core@4.2.1

## 4.2.0

### Patch Changes

- e8f6909: Documentation fix: server source `config.ingest` examples now use the
  `map` operator with direct request field paths instead of a bare object. A
  bare object like `{ url: 'req.url' }` is silently inert, so the ingest stayed
  empty and downstream `ingest.*` fields never resolved. Affects package hints,
  READMEs, the core source type docs, and the bundled CLI example.
- 6a72a32: The MCP `flow_simulate` and `flow_bundle` tools now accept a cloud
  flow id as `configPath`, so you can simulate or bundle a saved flow without a
  manual file round-trip, and repeated simulations reuse a prebuilt bundle for
  faster runs. Loading or fetching a flow with no default project set now
  returns a clear "no default project" error, and `flow_examples` surfaces a
  referenced package's shipped examples when a step has none inline. Bundle
  stats now report the real total bundle size and list package names instead of
  a per-package estimate, and the GA4 transformer documents its wiring contract
  via package hints.
- Updated dependencies [76d32c1]
- Updated dependencies [908d6f0]
- Updated dependencies [e8f6909]
- Updated dependencies [f4a9013]
- Updated dependencies [d65bbde]
- Updated dependencies [e8f6909]
- Updated dependencies [c27d3c1]
- Updated dependencies [654ba38]
- Updated dependencies [6a72a32]
- Updated dependencies [3eb2467]
- Updated dependencies [5b1a134]
- Updated dependencies [23d4b86]
- Updated dependencies [18c9469]
  - @walkeros/core@4.2.0

## 4.1.2

### Patch Changes

- @walkeros/core@4.1.2

## 4.1.1

### Patch Changes

- b0279ee: Add `extend` and `remove` to mapping rules. `extend` deep-merges a
  partial rule onto a package-shipped default (a `null` value clears an
  inherited field); `remove` strips fields from the produced payload. Rules
  without either keyword keep the existing replace behavior.
- Updated dependencies [b0279ee]
- Updated dependencies [b0279ee]
- Updated dependencies [0b7f494]
  - @walkeros/core@4.1.1

## 4.1.0

### Patch Changes

- 6cdc362: Add `@walkeros/transformer-ga4`: GA4 Measurement Protocol v2 decoder
  transformer with default mappings for 33 standard events. Server-side use via
  `source-express` in the `before` chain.

  Also: fix collector to preserve fan-out in `source.before` chains. Previously,
  when a before-transformer returned an array of events, only the first
  survived. This enables vendor-protocol decoders (GA4, Segment, Snowplow, etc.)
  to fan a batched request into N walkerOS events.

- Updated dependencies [e155ff8]
- Updated dependencies [e800974]
- Updated dependencies [e155ff8]
- Updated dependencies [1a8f2d7]
- Updated dependencies [1a8f2d7]
- Updated dependencies [b276173]
- Updated dependencies [dd9f5ad]
- Updated dependencies [c60ef35]
- Updated dependencies [adeebea]
- Updated dependencies [13aaeaa]
- Updated dependencies [e800974]
- Updated dependencies [adeebea]
- Updated dependencies [e800974]
- Updated dependencies [e800974]
- Updated dependencies [058f7ed]
- Updated dependencies [28a8ac2]
- Updated dependencies [fd6076e]
  - @walkeros/core@4.1.0
