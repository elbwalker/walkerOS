# @walkeros/server-destination-datamanager

## 4.11.0

### Minor Changes

- 275f454: The Data Manager destination now sends GA4 events with walkerOS
  identity by default (client and session IDs converted from `user.device` and
  `user.session`, the user ID from `user.id`), with event parameters, user
  properties, device and location fields and a default event name; with a Google
  Analytics entry, `page_location` and `page_referrer` (the full URLs) and the
  screen size go to Google by default, each under a mapped value. Both ad
  consent fields go on every event through a `como` map like the gtag
  destination's, `CONSENT_DENIED` for a key the event does not grant; the
  settings `consent`, `consentAdUserData` and `consentAdPersonalization` are
  removed, so set `como` instead. Values past Google's limits, such as a long ID
  or a lower-case currency, are sent as configured and named on a warning line
  instead of being cut or changed.

### Patch Changes

- Updated dependencies [a2a4208]
- Updated dependencies [275f454]
- Updated dependencies [edf54f1]
- Updated dependencies [a6950ee]
  - @walkeros/transformer-ga4@4.11.0
  - @walkeros/server-core@4.11.0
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
  - @walkeros/server-core@4.10.1

## 4.10.0

### Minor Changes

- fda46e3: Data Manager follows Google's current API: `testEventCode`,
  `batchSize`, `batchInterval` and the Display & Video 360 account types are
  removed (a flow that still sets `testEventCode` now ingests real events, so
  test with `validateOnly: true`), account IDs are digits only, `loginAccount`
  is accepted, and a Google Analytics destination needs no `transactionId` and
  sends no IP or user agent unless you set one. Identifiers follow Google's
  formatting rules (a phone number needs `+` or `00` and its country code, a
  value that is already hashed is not hashed again, an incomplete address is not
  sent), and a refused request, a value the destination cannot send and a field
  Google drops are each named on an ERROR line; the push returns Google's
  `requestId`. Tests and simulations that injected `env.fetch` now inject
  `env.sendServer`, an injected `env.authClient` now answers
  `getRequestHeaders()` instead of `getAccessToken()`, and the exported types no
  longer include API fields and request-status types the destination never
  sends.

### Patch Changes

- Updated dependencies [61030f8]
- Updated dependencies [527c632]
- Updated dependencies [0af174a]
- Updated dependencies [61030f8]
- Updated dependencies [61030f8]
- Updated dependencies [777c48d]
- Updated dependencies [4938120]
- Updated dependencies [777c48d]
- Updated dependencies [6d59900]
- Updated dependencies [6d59900]
- Updated dependencies [e3744e4]
- Updated dependencies [28df061]
- Updated dependencies [527c632]
- Updated dependencies [ffd9795]
- Updated dependencies [425c9b0]
- Updated dependencies [777c48d]
- Updated dependencies [f1745d7]
  - @walkeros/core@4.10.0
  - @walkeros/server-core@4.10.0

## 4.9.0

### Patch Changes

- 1306d8a: The Data Manager settings `batchSize` and `batchInterval` now say
  they have no effect: every event is sent in its own request. The `consent`
  description now says that request-level consent applies to each event without
  consent of its own, and the `credentials`, `userData`, `destinations` and
  `productDestinationId` descriptions are corrected. They appear in the docs
  settings table and in MCP `package_get`.
- 5313635: The package publishes a minimal example: one destination account with
  its conversion action, with authentication taken from the Google environment.
  The docs page renders the install line, the integrated code and the flow from
  it, and the package test runs the same settings.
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
  - @walkeros/server-core@4.9.0

## 4.8.2

### Patch Changes

- 964590a: A 2xx Data Manager answer whose body is not a JSON object is reported
  as a transport failure ("Data Manager answered with an unreadable body").
- 2374f54: A failed request is reported as a failed push (dead-letter queue, one
  ERROR line with the status) instead of counting as delivered or being logged
  at debug. Events a destination cannot send, such as a missing user identifier,
  fail with `missing-input`. Rules with `silent: true` send no event of their
  own.
- 2374f54: Failures carry the vendor's HTTP status, so a 4xx other than 429 is
  not retried and a 429 or 5xx is. Data Manager's `settings.logLevel` is
  removed; it was never read.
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
- Updated dependencies [2374f54]
  - @walkeros/core@4.8.2
  - @walkeros/server-core@4.8.2

## 4.8.1

### Patch Changes

- Updated dependencies [1062e99]
  - @walkeros/core@4.8.1
  - @walkeros/server-core@4.8.1

## 4.8.0

### Patch Changes

- Updated dependencies [7132619]
- Updated dependencies [5593d7b]
- Updated dependencies [421233d]
  - @walkeros/core@4.8.0
  - @walkeros/server-core@4.8.0

## 4.7.2

### Patch Changes

- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
- Updated dependencies [ff23953]
- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
  - @walkeros/core@4.7.2
  - @walkeros/server-core@4.7.2

## 4.7.1

### Patch Changes

- Updated dependencies [0635330]
- Updated dependencies [91e9aeb]
  - @walkeros/core@4.7.1
  - @walkeros/server-core@4.7.1

## 4.7.0

### Minor Changes

- 74821ed: New `ip` and `userAgent` settings on the Meta, Pinterest, Snapchat,
  TikTok, Reddit, X (Twitter), Bing, Criteo and Google Data Manager server
  destinations. Requests now send the client IP and user agent in each vendor's
  field by default, read from `ingest.ip`/`ingest.userAgent` or
  `user.ip`/`user.userAgent`. A mapped value still wins; set either setting to
  `false` to opt out.

### Patch Changes

- 74821ed: Simulate records every vendor call through one recorder, `observeEnv`
  from `@walkeros/core`, and runs offline: BigQuery, Data Manager and the
  Sheets, GCS and S3 stores reach the network through `env`. Client and `Env`
  types of BigQuery, Firehose, PostHog, SQS and Pub/Sub are structural.
  `@walkeros/cli` exports `resolveExportName` and `selectDevExamples` and drops
  `findExample` and `compareOutput`.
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
  - @walkeros/server-core@4.7.0

## 4.6.1

### Patch Changes

- @walkeros/core@4.6.1
- @walkeros/server-core@4.6.1

## 4.6.0

### Patch Changes

- @walkeros/server-core@4.6.0
- @walkeros/core@4.6.0

## 4.5.0

### Patch Changes

- Updated dependencies [63845bb]
- Updated dependencies [79cdcb0]
- Updated dependencies [756b571]
  - @walkeros/core@4.5.0
  - @walkeros/server-core@4.5.0

## 4.4.0

### Patch Changes

- Updated dependencies [6c89afb]
- Updated dependencies [393b942]
- Updated dependencies [034b1de]
- Updated dependencies [d00e2bd]
  - @walkeros/core@4.4.0
  - @walkeros/server-core@4.4.0

## 4.3.2

### Patch Changes

- @walkeros/core@4.3.2
- @walkeros/server-core@4.3.2

## 4.3.1

### Patch Changes

- Updated dependencies [f2030ab]
- Updated dependencies [2d6ab82]
  - @walkeros/core@4.3.1
  - @walkeros/server-core@4.3.1

## 4.3.0

### Patch Changes

- Updated dependencies [e01036e]
- Updated dependencies [e01036e]
- Updated dependencies [98801c9]
- Updated dependencies [f8408fd]
- Updated dependencies [907eed0]
- Updated dependencies [9506e3e]
  - @walkeros/core@4.3.0
  - @walkeros/server-core@4.3.0

## 4.2.1

### Patch Changes

- Updated dependencies [5cbcd23]
- Updated dependencies [31c6858]
- Updated dependencies [d1b41ca]
- Updated dependencies [0a8a08b]
- Updated dependencies [8afb7cc]
  - @walkeros/core@4.2.1
  - @walkeros/server-core@4.2.1

## 4.2.0

### Minor Changes

- e8f6909: Add an optional, strictly-typed `config.credentials` field to
  destinations, stores, and sources. Service-account credentials now configure
  under `config.credentials`, validated per package and resolved from `$env`.
  The package-specific `settings.credentials` still works but is deprecated, so
  move credentials to `config.credentials`. The raw `settings.<sdk>` passthrough
  (e.g. `settings.bigquery`) is unchanged.

### Patch Changes

- Updated dependencies [76d32c1]
- Updated dependencies [908d6f0]
- Updated dependencies [e8f6909]
- Updated dependencies [f4a9013]
- Updated dependencies [d65bbde]
- Updated dependencies [2d64ed2]
- Updated dependencies [e8f6909]
- Updated dependencies [c27d3c1]
- Updated dependencies [654ba38]
- Updated dependencies [6a72a32]
- Updated dependencies [3eb2467]
- Updated dependencies [5b1a134]
- Updated dependencies [23d4b86]
- Updated dependencies [18c9469]
  - @walkeros/core@4.2.0
  - @walkeros/server-core@4.2.0

## 4.1.2

### Patch Changes

- @walkeros/core@4.1.2
- @walkeros/server-core@4.1.2

## 4.1.1

### Patch Changes

- Updated dependencies [b0279ee]
- Updated dependencies [b0279ee]
- Updated dependencies [0b7f494]
  - @walkeros/core@4.1.1
  - @walkeros/server-core@4.1.1

## 4.1.0

### Patch Changes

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
  - @walkeros/server-core@4.1.0

## 4.0.2

### Patch Changes

- Updated dependencies [a6a0ea7]
  - @walkeros/core@4.0.2
  - @walkeros/server-core@4.0.2

## 4.0.1

### Patch Changes

- Updated dependencies [381dfe7]
- Updated dependencies [1524275]
- Updated dependencies [03d7055]
  - @walkeros/core@4.0.1
  - @walkeros/server-core@4.0.1

## 4.0.0

### Major Changes

- 93ea9c4: Event model v4: breaking changes to the `Event`, `Source`, and
  `Entity` shapes.
  - `event.id` is now a W3C span_id (16 lowercase hex chars), generated by the
    collector. Reference: W3C Trace Context (W3C Recommendation, January 2020).
  - `event.version`, `event.group`, `event.count` are removed.
  - `source.type` is now the source kind (e.g. `browser`, `gtag`, `mcp`, `cli`).
    New `source.platform` holds the runtime (`web` | `server` | `app` | ...).
  - `source.id` and `source.previous_id` are removed.
  - Browser source now sets `source.url` and `source.referrer`.
  - MCP source sets `source.tool` per emission. CLI source sets
    `source.command`.
  - `Entity.nested` and `Entity.context` are now optional. Root `event.nested`
    and `event.context` remain required.
  - Each source self-registers via TypeScript module augmentation of `SourceMap`
    in `@walkeros/core`.
  - `Mapping.Rule.skip` is renamed to `Mapping.Rule.silent`. Customer flow.json
    configs using `skip: true` in mapping rules must rename to `silent: true`.
    Hard cut: no legacy alias, the field is gone.

### Patch Changes

- Updated dependencies [93ea9c4]
- Updated dependencies [465775c]
- Updated dependencies [942a7fe]
- Updated dependencies [cfc7469]
- Updated dependencies [8e06b1f]
- Updated dependencies [3d50dd6]
- Updated dependencies [1ef33d9]
  - @walkeros/core@4.0.0
  - @walkeros/server-core@4.0.0

## 3.4.2

### Patch Changes

- @walkeros/core@3.4.2
- @walkeros/server-core@3.4.2

## 3.4.1

### Patch Changes

- Updated dependencies [12adf24]
- Updated dependencies [75aa26b]
  - @walkeros/core@3.4.1
  - @walkeros/server-core@3.4.1

## 3.4.0

### Minor Changes

- 724f97e: Migrate every step example in every walkerOS package to the
  standardized `[callable, ...args][]` shape introduced in `@walkeros/core`.
  Every step example's `out` is now an array of effect tuples whose first
  element is the callable's public SDK name (`'gtag'`, `'analytics.track'`,
  `'fbq'`, `'dataLayer.push'`, `'sendServer'`, `'fetch'`, `'trackClient.track'`,
  `'amplitude.track'`, `'fs.writeFile'`, `'producer.send'`, `'client.xadd'`,
  `'client.send'`, `'dataset.table.insert'`, etc.). Source examples use `'elb'`
  as the callable; transformer examples use the reserved `'return'` keyword;
  store examples use store-operation callables (`'get'`, `'set'`). Tests capture
  real calls on each component's spy and assert against `example.out` directly —
  the hardcoded `PACKAGE_CALLS` registry in the app is no longer consulted
  (emptied; plan #3 removes it structurally).

### Patch Changes

- Updated dependencies [74940cc]
- Updated dependencies [525f5d9]
  - @walkeros/core@3.4.0
  - @walkeros/server-core@3.4.0

## 3.3.1

### Patch Changes

- @walkeros/server-core@3.3.1
- @walkeros/core@3.3.1

## 3.3.0

### Patch Changes

- Updated dependencies [2849acb]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
  - @walkeros/core@3.3.0
  - @walkeros/server-core@3.3.0

## 3.2.0

### Patch Changes

- Updated dependencies [eb865e1]
- Updated dependencies [c0a53f9]
- Updated dependencies [f007c9f]
- Updated dependencies [bf2dc5b]
- Updated dependencies [da0b640]
  - @walkeros/core@3.2.0
  - @walkeros/server-core@3.2.0

## 3.1.1

### Patch Changes

- @walkeros/core@3.1.1
- @walkeros/server-core@3.1.1

## 3.1.0

### Patch Changes

- Updated dependencies [dfc6738]
- Updated dependencies [966342b]
- Updated dependencies [bee8ba7]
- Updated dependencies [966342b]
- Updated dependencies [df990d4]
  - @walkeros/core@3.1.0
  - @walkeros/server-core@3.1.0

## 3.0.2

### Patch Changes

- @walkeros/core@3.0.2
- @walkeros/server-core@3.0.2

## 3.0.1

### Patch Changes

- @walkeros/core@3.0.1
- @walkeros/server-core@3.0.1

## 3.0.0

### Patch Changes

- 499e27a: Add sideEffects declarations to all packages for bundler tree-shaking
  support.
- Updated dependencies [2b259b6]
- Updated dependencies [2614014]
- Updated dependencies [6ae0ee3]
- Updated dependencies [37299a9]
- Updated dependencies [499e27a]
- Updated dependencies [0e5eede]
- Updated dependencies [d11f574]
- Updated dependencies [d11f574]
- Updated dependencies [1fe337a]
- Updated dependencies [5cb84c1]
- Updated dependencies [23f218a]
- Updated dependencies [499e27a]
- Updated dependencies [c83d909]
- Updated dependencies [b6c8fa8]
  - @walkeros/core@3.0.0
  - @walkeros/server-core@3.0.0

## 2.1.1

### Patch Changes

- Updated dependencies [fab477d]
  - @walkeros/core@2.1.1
  - @walkeros/server-core@2.1.1

## 2.1.0

### Minor Changes

- 97df0b2: Step examples: upgrade all packages to blueprint pattern with inline
  mapping, no intermediate variables, no `all` export

### Patch Changes

- Updated dependencies [7fc4cee]
- Updated dependencies [7fc4cee]
- Updated dependencies [cb2da05]
- Updated dependencies [2bbe8c8]
- Updated dependencies [3eb6416]
- Updated dependencies [02a7958]
- Updated dependencies [97df0b2]
- Updated dependencies [97df0b2]
- Updated dependencies [026c412]
- Updated dependencies [7d38d9d]
  - @walkeros/core@2.1.0
  - @walkeros/server-core@2.1.0

## 2.0.1

## 1.0.6

### Patch Changes

- Updated dependencies [7b2d750]
  - @walkeros/core@1.4.0
  - @walkeros/server-core@2.0.0

## 1.0.5

### Patch Changes

- Updated dependencies [a4cc1ea]
  - @walkeros/core@1.3.0
  - @walkeros/server-core@1.0.5

## 1.0.4

### Patch Changes

- Updated dependencies [7ad6cfb]
  - @walkeros/core@1.2.2
  - @walkeros/server-core@1.0.4

## 1.0.3

### Patch Changes

- Updated dependencies [6256c12]
  - @walkeros/core@1.2.1
  - @walkeros/server-core@1.0.3

## 1.0.2

### Patch Changes

- Updated dependencies [f39d9fb]
- Updated dependencies [888bbdf]
  - @walkeros/core@1.2.0
  - @walkeros/server-core@1.0.2

## 1.0.1

### Patch Changes

- Updated dependencies [b65b773]
- Updated dependencies [20eca6e]
  - @walkeros/core@1.1.0
  - @walkeros/server-core@1.0.1

## 1.0.0

### Major Changes

- 67c9e1d: Hello World! walkerOS v1.0.0

  Open-source event data collection. Collect event data for digital analytics in
  a unified and privacy-centric way.

### Patch Changes

- Updated dependencies [67c9e1d]
  - @walkeros/core@1.0.0
  - @walkeros/server-core@1.0.0
