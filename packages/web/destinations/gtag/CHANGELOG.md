# @walkeros/web-destination-gtag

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
- Updated dependencies [edf54f1]
- Updated dependencies [a2a4208]
- Updated dependencies [275f454]
- Updated dependencies [a6950ee]
  - @walkeros/web-core@4.11.0
  - @walkeros/transformer-ga4@4.11.0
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
  - @walkeros/web-core@4.10.1

## 4.10.0

### Minor Changes

- 61030f8: Observe v1 is removed: no `elbObserve` URL parameter, no Observe
  sessions, no journey assembly and no trace-level capture of vendor calls. The
  new Observe reporter replaces it (see the Observe reporter changeset).

  Migration:
  - Delete `config.observe`, `collector.observe` of the old shape, the `observe`
    `startFlow` option, `pageObserveSlot`, `elbPreviewSession` and the `observe`
    wrap option. `flows.<name>.config` now accepts only `platform`, `url`,
    `settings` and `bundle`; any other key fails `walkeros validate` with
    `UNKNOWN_KEY` at its path.
  - `observeEnv` is now `recordEnv` and `ObservedEnv` is `RecordedEnv`, with no
    alias. The recorder takes no `record` callback and reports no `unresolved`
    paths, and `wrapEnv` no longer returns `unresolved`.
  - Removed from `@walkeros/core`: `observeFromEnv`, `assembleJourneys` and the
    journey types, `createTelemetryObserver`, the trace state helpers,
    `Destination.Instance.calls`, `Collector.Instance.observeLevel` and
    `FlowState.calls`. The `observers` option and `FlowState` stay.
  - A page on the new web-core no longer strips the old `elbObserve` and
    `elbPreviewSession` URL parameters (`elbPreview` is still stripped). The
    preview grant verifier takes a page and its origin only (`origin` is
    required); the `ses` and `sb` claims are gone.
  - The runner no longer reads `WALKEROS_OBSERVE_LEVEL`, the observer variables
    or the `WALKEROS_PREVIEW_*` intake variables, and `createHealthServer` takes
    `(port, logger)`. The `previewGrantTargets` wrap option is removed.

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
  - @walkeros/web-core@4.10.0

## 4.9.0

### Patch Changes

- 29d2218: The gtag and d8a destinations now set `analytics_storage` from
  `analytics` consent instead of `functional` by default, matching what the
  Cookiebot, CookieFirst and CookiePro sources report. With the Usercentrics
  source, map your measurement category to `analytics` in its `categoryMap`. If
  your consent commands report measurement consent as `functional`, map it
  yourself, like
  `como: { functional: 'analytics_storage', marketing: ['ad_storage', 'ad_user_data', 'ad_personalization'] }`.
  When several consent keys map to one parameter, the parameter is granted only
  if all of them are granted in the current consent state; before, the key that
  came last won.
- 5313635: The sample events from `getEvent` now use the standard event names:
  `checkout start` replaces `checkout view`, an order carries `tax` and `total`,
  a promotion names its placement `slot`, and product events carry `currency`.
  Order `value` is now the merchandise value: the `order complete` sample goes
  from 555 to 462, and the gross amount charged is `total` (467.22). The
  destination examples read `data.tax`, `data.slot` and the search keys
  `data.term` and `data.results`, and gross fields such as Matomo `grandTotal`
  read `data.total` first, then `data.value`. The CLI ships default event
  contracts for common site types in `examples/contracts/`.
- 1306d8a: Step examples carry event timestamps in milliseconds, as the walkerOS
  event model defines them, instead of seconds that read as a date in
  January 1970. Where an example's output repeats the timestamp, such as
  `event_timestamp` in the gtag include example or the event a transformer
  example returns, the output shows the same value.
- 1306d8a: The Consent Mode v2 example says which setup it shows: without
  `config.consent` the first consent command sends the denied default before the
  update; with `config.consent` the denied default goes out before `config`,
  when the destination starts.
- 34fd225: The gtag examples show the GA4 recommended events for page view,
  product view, product add and order complete, with the calls as `window.gtag`
  records them. The GA4 init example sets `pageview: false`: without it, gtag
  sends its own page_view on `config` and every walkerOS page view counts twice.
- 5313635: The gtag settings say what they do: `gtm.domain` is the URL the
  container ID is appended to, up to `?id=`; `ga4.pageview: false` stops gtag's
  own page_view (history-change page views still fire); `ads.currency` defaults
  to EUR and mapped data replaces it; and an Ads `label` sends a conversion only
  when its rule also has a name.
- Updated dependencies [a67546d]
- Updated dependencies [29d2218]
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
- Updated dependencies [5313635]
  - @walkeros/core@4.9.0
  - @walkeros/web-core@4.9.0

## 4.8.2

### Patch Changes

- 2374f54: A GA4 parameter whose name is empty, or collides with another after
  normalization, is dropped with one ERROR line per cause and the event is still
  sent; before, it logged a warning per event and the later value overwrote the
  earlier. gtag.js and GTM containers load through walkerOS.
- 2374f54: A failed vendor call, a missing required setting (`config`) and an
  event that cannot be sent (`missing-input`) are reported as failed pushes,
  with the dead-letter queue and one ERROR line, instead of counting as
  delivered. Rules with `silent: true` send no event. Settings schemas reject
  unknown keys.
- b1d65e2: Web destinations that load a vendor script inject it through the
  document of their `env`, so simulation and server-side rendering work without
  a browser page. A page still gets the script in its own document by default,
  and a missing document fails the push with `vendor-not-ready`.
- 2374f54: Vendor scripts load through walkerOS: a blocked or slow script fails
  later events visibly (`vendor-not-loaded`, `vendor-timeout`) instead of losing
  them. Pushes made while the script loads wait for it, and each script is
  injected once per page.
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
- Updated dependencies [b1d65e2]
- Updated dependencies [964590a]
- Updated dependencies [2374f54]
  - @walkeros/core@4.8.2
  - @walkeros/web-core@4.8.2

## 4.8.1

### Patch Changes

- Updated dependencies [1062e99]
  - @walkeros/core@4.8.1
  - @walkeros/web-core@4.8.1

## 4.8.0

### Patch Changes

- 5593d7b: The settings schema now lists the GA4 settings `scriptSrc` and
  `init`, so `walkeros validate` no longer warns about them as unknown
  properties.
- Updated dependencies [7132619]
- Updated dependencies [5593d7b]
- Updated dependencies [421233d]
  - @walkeros/core@4.8.0
  - @walkeros/web-core@4.8.0

## 4.7.2

### Patch Changes

- 98398fe: The GTM destination pushes the whole walkerOS event to the dataLayer
  when no data mapping is configured, with `event` set to its name. Before, such
  a push carried only the event name. Pushes with a mapping are unchanged and
  still carry only the mapped values.
- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
- Updated dependencies [ff23953]
- Updated dependencies [ff23953]
- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
  - @walkeros/core@4.7.2
  - @walkeros/web-core@4.7.2

## 4.7.1

### Patch Changes

- Updated dependencies [91e9aeb]
- Updated dependencies [0635330]
- Updated dependencies [91e9aeb]
- Updated dependencies [0635330]
  - @walkeros/web-core@4.7.1
  - @walkeros/core@4.7.1

## 4.7.0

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
  - @walkeros/web-core@4.7.0

## 4.6.1

### Patch Changes

- @walkeros/core@4.6.1
- @walkeros/web-core@4.6.1

## 4.6.0

### Patch Changes

- @walkeros/core@4.6.0
- @walkeros/web-core@4.6.0

## 4.5.0

### Minor Changes

- b05060a: The GTM destination no longer pushes the `gtm.js` start event into
  the dataLayer unless it loads the container itself. Set `loadScript: true` to
  have walkerOS install GTM, start event included. Without it, walkerOS only
  pushes your mapped events, so an existing container's triggers are left alone.

### Patch Changes

- Updated dependencies [63845bb]
- Updated dependencies [79cdcb0]
- Updated dependencies [756b571]
  - @walkeros/core@4.5.0
  - @walkeros/web-core@4.5.0

## 4.4.0

### Minor Changes

- f76906a: The `js` command is no longer sent when gtag already exists. It
  announces that gtag initialised, so sending a second one after a tag manager
  has already bootstrapped gtag asserts a false, later initialisation time.
  walkerOS now sends it only when it bootstraps gtag itself.

  Added `ga4.init` for the stronger case: set it to `false` when your container
  already configures the measurement ID, and walkerOS skips `js`, `config` and
  the script load entirely, sending only events.

- 3de22db: GA4 parameter names carrying characters GA4 rejects are now
  rewritten, so a tagged `creative-type` arrives as `data_creative_type` instead
  of going missing. `source_platform` and `user_id` are no longer sent: GA4
  reads the first as a manual campaign and reports that traffic as Unassigned.
  Event names are unchanged.

### Patch Changes

- e896a7f: Fixed gtag.js failing to load when `server_container_url` was set,
  which requested the script from the server container and was rejected.
  First-party loading now uses the new `ga4.scriptSrc` setting, pointing at the
  tag serving path configured in your server container, and falls back to
  googletagmanager.com if that script fails to load.
- Updated dependencies [6c89afb]
- Updated dependencies [393b942]
- Updated dependencies [034b1de]
- Updated dependencies [d00e2bd]
  - @walkeros/core@4.4.0
  - @walkeros/web-core@4.4.0

## 4.3.2

### Patch Changes

- 9f773b6: The GA4 destination now loads gtag.js first-party from your server
  container. When `server_container_url` is set and script loading is enabled,
  gtag.js is fetched from `<server_container_url>/gtag/js` instead of
  googletagmanager.com. Without a server container configured, loading is
  unchanged.
  - @walkeros/core@4.3.2
  - @walkeros/web-core@4.3.2

## 4.3.1

### Patch Changes

- Updated dependencies [f2030ab]
- Updated dependencies [2d6ab82]
- Updated dependencies [74eacdd]
  - @walkeros/core@4.3.1
  - @walkeros/web-core@4.3.1

## 4.3.0

### Minor Changes

- e01036e: Flow observation records now carry per-event journey correlation: a
  W3C `traceparent` links a web send to the server flow that receives it, plus
  the originating source id and a monotonic sequence that makes dropped
  telemetry visible. At trace level, destinations can opt in to recording their
  outgoing vendor calls.

### Patch Changes

- 3aa2cd9: Consent Mode now sets the denied `consent default` before `config`,
  as Google requires. Add `como_advanced` to enable advanced mode (default at
  page load with `wait_for_update`) for non-EU setups. Sites that do not use
  consent are unaffected.
- Updated dependencies [83ea3c6]
- Updated dependencies [e01036e]
- Updated dependencies [e01036e]
- Updated dependencies [98801c9]
- Updated dependencies [f8408fd]
- Updated dependencies [907eed0]
- Updated dependencies [9506e3e]
- Updated dependencies [d28a8ea]
- Updated dependencies [ebd193f]
  - @walkeros/web-core@4.3.0
  - @walkeros/core@4.3.0

## 4.2.1

### Patch Changes

- Updated dependencies [5cbcd23]
- Updated dependencies [31c6858]
- Updated dependencies [d1b41ca]
- Updated dependencies [0a8a08b]
- Updated dependencies [8afb7cc]
  - @walkeros/core@4.2.1
  - @walkeros/web-core@4.2.1

## 4.2.0

### Patch Changes

- d65bbde: Internal type-safety cleanup: removed unsafe casts around browser
  globals and env mocks by typing each destination's `Env` and reading globals
  through `getEnv<Env>(env)`. No behavior change.
- Updated dependencies [76d32c1]
- Updated dependencies [908d6f0]
- Updated dependencies [e8f6909]
- Updated dependencies [f4a9013]
- Updated dependencies [d65bbde]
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
  - @walkeros/web-core@4.2.0

## 4.1.2

### Patch Changes

- @walkeros/core@4.1.2
- @walkeros/web-core@4.1.2

## 4.1.1

### Patch Changes

- e15199b: Add Google Ads Enhanced Conversions support. Set
  `enhancedConversions` on the `ads` settings to map event fields to Google's
  `user_data`, sent before each conversion.
- Updated dependencies [b0279ee]
- Updated dependencies [b0279ee]
- Updated dependencies [0b7f494]
- Updated dependencies [edd3836]
  - @walkeros/core@4.1.1
  - @walkeros/web-core@4.1.1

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
  - @walkeros/web-core@4.1.0

## 4.0.2

### Patch Changes

- @walkeros/web-core@4.0.2

## 4.0.1

### Patch Changes

- @walkeros/web-core@4.0.1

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
  - @walkeros/web-core@4.0.0

## 3.4.2

### Patch Changes

- @walkeros/web-core@3.4.2

## 3.4.1

### Patch Changes

- Updated dependencies [caea905]
  - @walkeros/web-core@3.4.1

## 3.4.0

### Minor Changes

- 525f5d9: Introduce the standardized `StepExample.out` shape:
  `[callable, ...args][]` where each tuple is a function call (first element is
  the callable name) or a `['return', value]` tuple for transformer-style
  returns. Every effect is self-describing; docs and tools can render it
  uniformly without a per-package registry.

  Ship the shared `formatOut` renderer from `@walkeros/core` for docs + app.
  Also exports `StepEffect` and `StepOut` types. Migrate
  `@walkeros/web-destination-gtag` to the new shape as the canary — its
  multi-tool outputs (GA4 + Ads + GTM) now flatten into a single array of
  `gtag(...)` and `dataLayer.push(...)` tuples in observed execution order.
  Remaining destination packages ship the old shape until the bulk migration
  (separate plan).

### Patch Changes

- @walkeros/web-core@3.4.0

## 3.3.1

### Patch Changes

- @walkeros/web-core@3.3.1

## 3.3.0

### Minor Changes

- 08c365a: **BREAKING:** `settings.include` and `mapping.settings.*.include`
  have been removed. Use `config.include` (destination-level) and
  `mapping.include` (per-event rule-level) instead. The include logic is now
  handled by the walkerOS core/collector — the destination receives
  pre-flattened properties in `context.data` automatically.

  Migration:

  Before:

  ```json
  "config": {
    "settings": { "ga4": { "include": ["data"] } }
  }
  ```

  After:

  ```json
  "config": {
    "include": ["data"]
  }
  ```

  For per-event overrides:

  Before:

  ```json
  "mapping": { "order": { "complete": { "settings": { "ga4": { "include": ["data", "globals"] } } } } }
  ```

  After:

  ```json
  "mapping": { "order": { "complete": { "include": ["data", "globals"] } } }
  ```

### Patch Changes

- 08c365a: Add `command` field to `Flow.StepExample` for routing non-event
  inputs through walker commands (`consent`, `user`, `run`, `config`). Replaces
  the gtag-only `_consent: true` magic marker pattern. Test runners can now
  explicitly opt into `elb('walker <command>', in)` instead of pushing `in` as a
  regular event.

  **Breaking for anyone copying gtag's step-example test runner:** the
  `_consent: true` magic marker on `mapping` is gone. Migrate to
  `command: 'consent'` on `Flow.StepExample`.
  - @walkeros/web-core@3.3.0

## 3.2.0

### Patch Changes

- @walkeros/web-core@3.2.0

## 3.1.1

### Patch Changes

- @walkeros/web-core@3.1.1

## 3.1.0

### Patch Changes

- Updated dependencies [ff58828]
  - @walkeros/web-core@3.1.0

## 3.0.2

### Patch Changes

- @walkeros/web-core@3.0.2

## 3.0.1

### Patch Changes

- @walkeros/web-core@3.0.1

## 3.0.0

### Patch Changes

- 499e27a: Add sideEffects declarations to all packages for bundler tree-shaking
  support.
- Updated dependencies [499e27a]
  - @walkeros/web-core@3.0.0

## 2.1.1

### Patch Changes

- @walkeros/web-core@2.1.1

## 2.1.0

### Minor Changes

- 97df0b2: Step examples: upgrade all packages to blueprint pattern with inline
  mapping, no intermediate variables, no `all` export

### Patch Changes

- @walkeros/web-core@2.1.0

## 2.0.1

## 1.0.6

### Patch Changes

- @walkeros/web-core@2.0.0

## 1.0.5

### Patch Changes

- @walkeros/web-core@1.0.5

## 1.0.4

### Patch Changes

- @walkeros/web-core@1.0.4

## 1.0.3

### Patch Changes

- @walkeros/web-core@1.0.3

## 1.0.2

### Patch Changes

- @walkeros/web-core@1.0.2

## 1.0.1

### Patch Changes

- b65b773: Remove initializeGtag workaround from on() handler

  The `on('consent')` handler no longer needs to call `initializeGtag()` as a
  workaround. With the collector fix, `on()` is now guaranteed to run after
  `init()` completes, so `window.gtag` is always available.
  - @walkeros/web-core@1.0.1

## 1.0.0

### Major Changes

- 67c9e1d: Hello World! walkerOS v1.0.0

  Open-source event data collection. Collect event data for digital analytics in
  a unified and privacy-centric way.

### Patch Changes

- Updated dependencies [67c9e1d]
  - @walkeros/web-core@1.0.0
