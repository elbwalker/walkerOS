# @walkeros/server-source-gcp

## 4.11.0

### Patch Changes

- Updated dependencies [edf54f1]
- Updated dependencies [a6950ee]
  - @walkeros/collector@4.11.0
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
  - @walkeros/collector@4.10.1

## 4.10.0

### Patch Changes

- 777c48d: The Pub/Sub pull source now lets messages in flight finish on
  shutdown and nacks what is left at `shutdownTimeoutMs`, so Pub/Sub redelivers
  them. The default is 5000 ms instead of 30000, to fit the collector's 8 second
  shutdown.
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
  - @walkeros/collector@4.10.0

## 4.9.0

### Patch Changes

- 5313635: The Pub/Sub `decoder` descriptions say what `text` and `raw` forward
  and that those events need a before transformer that sets the event name,
  otherwise the collector rejects them. The setup `ackDeadlineSeconds`
  description states that an unset value leaves Pub/Sub's own default of 10
  seconds. The push `projectId` description no longer claims the value appears
  in error messages.
- 1306d8a: The Fetch `path` setting is described as a single route path that
  `paths` overrides, and it is no longer marked deprecated. The Criteo
  Quickstart uses a numeric `partnerId` placeholder. Type docs now say that an
  open breaker fails events with `breaker-open` and that server bundles target
  Node 20. Example env mocks are typed without casts.
- Updated dependencies [a67546d]
- Updated dependencies [5313635]
- Updated dependencies [5313635]
- Updated dependencies [34fd225]
- Updated dependencies [1306d8a]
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
- Updated dependencies [1fb57b0]
- Updated dependencies [5313635]
  - @walkeros/core@4.9.0
  - @walkeros/collector@4.9.0

## 4.8.2

### Patch Changes

- 2374f54: A push that failed for a reason a resend cannot fix (a missing
  setting, a 4xx, a destination that is not ready) is acknowledged: SQS deletes
  the message, Pub/Sub acks it, HTTP sources answer 200. Only retryable failures
  nack or answer 500, or 207 for a batch, with the fixed text
  `Event was not processed`.
- 2374f54: A nack for a retryable failure logs at DEBUG, because the collector's
  ERROR line reports the cause once per minute instead of one line per message.
  Transient Pub/Sub stream errors and SQS receive errors that the SDK or loop
  retries log at WARN instead of ERROR.
- Updated dependencies [2374f54]
- Updated dependencies [2374f54]
- Updated dependencies [7e5fc27]
- Updated dependencies [2374f54]
- Updated dependencies [2374f54]
- Updated dependencies [2374f54]
- Updated dependencies [2374f54]
- Updated dependencies [7e5fc27]
- Updated dependencies [2374f54]
- Updated dependencies [964590a]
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
  - @walkeros/collector@4.8.2
  - @walkeros/core@4.8.2

## 4.8.1

### Patch Changes

- Updated dependencies [7df8a2e]
- Updated dependencies [1062e99]
  - @walkeros/collector@4.8.1
  - @walkeros/core@4.8.1

## 4.8.0

### Patch Changes

- 421233d: The Cloud Function and Pub/Sub push handlers now accept the request
  headers that Express and the Functions Framework pass, where a header value
  may be undefined. The typed handler from `Source.getSource` now plugs straight
  into `http()` from the Functions Framework or an Express route, without a
  cast.
- Updated dependencies [7132619]
- Updated dependencies [5593d7b]
- Updated dependencies [421233d]
  - @walkeros/core@4.8.0
  - @walkeros/collector@4.8.0

## 4.7.2

### Patch Changes

- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
- Updated dependencies [ff23953]
- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
  - @walkeros/core@4.7.2
  - @walkeros/collector@4.7.2

## 4.7.1

### Patch Changes

- Updated dependencies [0635330]
- Updated dependencies [0635330]
- Updated dependencies [91e9aeb]
  - @walkeros/collector@4.7.1
  - @walkeros/core@4.7.1

## 4.7.0

### Minor Changes

- 64b06de: Packages with several exports, such as the GCP and AWS sources and
  destinations, now publish a settings schema per export. `walkeros validate`
  and MCP `package_get` use the schema of the export a step imports. Pub/Sub,
  BigQuery, SNS and SQS steps pinned to this release or later are checked
  instead of skipped; older pins still report a skip.

### Patch Changes

- 74821ed: Simulate records every vendor call through one recorder, `observeEnv`
  from `@walkeros/core`, and runs offline: BigQuery, Data Manager and the
  Sheets, GCS and S3 stores reach the network through `env`. Client and `Env`
  types of BigQuery, Firehose, PostHog, SQS and Pub/Sub are structural.
  `@walkeros/cli` exports `resolveExportName` and `selectDevExamples` and drops
  `findExample` and `compareOutput`.
- 74821ed: Simulate starts only the simulated step, and a simulated transformer
  continues through its `next`. Source simulations list the commands a source
  issues as `elb` calls; `--page-url` sets the web page. Express flows need no
  port. Packages with several exports use per-export examples and mocks, and a
  destination without a mock env is refused instead of calling the vendor.
- Updated dependencies [786a860]
- Updated dependencies [74821ed]
- Updated dependencies [06b498a]
- Updated dependencies [7e5e3de]
- Updated dependencies [b9668bf]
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
  - @walkeros/collector@4.7.0
  - @walkeros/core@4.7.0

## 4.6.1

### Patch Changes

- @walkeros/collector@4.6.1
- @walkeros/core@4.6.1

## 4.6.0

### Patch Changes

- Updated dependencies [8802281]
  - @walkeros/collector@4.6.0
  - @walkeros/core@4.6.0

## 4.5.0

### Patch Changes

- 9fef968: The AWS Lambda and GCP Cloud Functions sources now forward every
  field of the incoming request body to the collector, not just `event`, `data`,
  `context`, `user`, `globals`, and `consent`. Fields such as `source` (release
  and trace provenance) ride through and accumulate across crossings, matching
  the Express and Fetch sources; as with those sources, a client can also supply
  `id`, `timestamp`, `consent`, `user`, and `source`, which the collector treats
  as values rather than overriding. Both sources now accept `name` as the
  event-name field, the walkerOS standard; `{"event": "..."}` keeps working as a
  legacy alias and is removed at the next major.
- 79cdcb0: Server sources answer rejected client input with 4xx JSON instead of
  unhandled errors or 500s: unparseable bodies return 400 at the HTTP boundary,
  and invalid events return 400 with the reason wherever the response is still
  open (synchronous handling; in the express default respond-first mode the 200
  ack has already been sent, so the rejection surfaces as a warn and a counter
  instead) (`push` resolves `{ok: false, invalid: true, error}`). Genuine
  pipeline failures return 500 instead of `success: true`. Invalid input now
  counts on `collector.status.sources.<id>.rejected` instead of inflating
  `status.failed`. The express source no longer sends `X-Powered-By` and now
  sets `X-Content-Type-Options: nosniff` on every response.
- 756b571: Server sources now share one request scope and one event envelope, so
  `config.ingest` paths and POST body forms behave identically on Express,
  Fetch, Lambda and Cloud Functions. Batches and bare arrays are accepted
  everywhere, and a destination before-chain fan-out no longer drops all but the
  first event. Breaking: AWS `requestContext.*` moves under `raw.*`, Express
  drops `protocol` and `hostname`, and Fetch `{ fn }` header mappings become
  `{ key: 'headers.*' }`. See the migration guide.
- Updated dependencies [63845bb]
- Updated dependencies [79cdcb0]
- Updated dependencies [756b571]
  - @walkeros/core@4.5.0
  - @walkeros/collector@4.5.0

## 4.4.0

### Patch Changes

- 034b1de: Events pushed before the collector runs are now held and replayed at
  run instead of being dropped, bounded by `queueMax`. `walker init <element>`
  re-fires load triggers for already-tracked elements, restoring the SPA re-init
  pattern. Queue sources start consuming at run and no longer acknowledge
  messages the pipeline did not accept.
- Updated dependencies [393b942]
- Updated dependencies [6c89afb]
- Updated dependencies [393b942]
- Updated dependencies [35756dd]
- Updated dependencies [034b1de]
- Updated dependencies [d00e2bd]
  - @walkeros/collector@4.4.0
  - @walkeros/core@4.4.0

## 4.3.2

### Patch Changes

- @walkeros/collector@4.3.2
- @walkeros/core@4.3.2

## 4.3.1

### Patch Changes

- Updated dependencies [f2030ab]
- Updated dependencies [2d6ab82]
  - @walkeros/core@4.3.1
  - @walkeros/collector@4.3.1

## 4.3.0

### Patch Changes

- Updated dependencies [e01036e]
- Updated dependencies [e01036e]
- Updated dependencies [98801c9]
- Updated dependencies [f8408fd]
- Updated dependencies [907eed0]
- Updated dependencies [9506e3e]
  - @walkeros/collector@4.3.0
  - @walkeros/core@4.3.0

## 4.2.1

### Patch Changes

- Updated dependencies [bd9188d]
- Updated dependencies [d8aebd1]
- Updated dependencies [5cbcd23]
- Updated dependencies [31c6858]
- Updated dependencies [d1b41ca]
- Updated dependencies [0a8a08b]
- Updated dependencies [8afb7cc]
- Updated dependencies [8afb7cc]
  - @walkeros/collector@4.2.1
  - @walkeros/core@4.2.1

## 4.2.0

### Minor Changes

- e8f6909: Add an optional, strictly-typed `config.credentials` field to
  destinations, stores, and sources. Service-account credentials now configure
  under `config.credentials`, validated per package and resolved from `$env`.
  The package-specific `settings.credentials` still works but is deprecated, so
  move credentials to `config.credentials`. The raw `settings.<sdk>` passthrough
  (e.g. `settings.bigquery`) is unchanged.

### Patch Changes

- 59aa9e1: Refresh runtime dependencies to their latest majors: Express 5,
  Commander 15, better-sqlite3 12, @libsql/client 0.17, Google Cloud
  functions-framework 5, mixpanel 0.22, and jsdom 29. No public API changes;
  installs now pull the current versions of these SDKs.
- 776e5f9: Step examples are no longer bundled into production output. They were
  accidentally exported from the production entry of these packages and pulled
  into bundled JS. Examples remain available via the package `./dev` subpath for
  simulation and testing.
- Updated dependencies [76d32c1]
- Updated dependencies [5b1a134]
- Updated dependencies [908d6f0]
- Updated dependencies [654ba38]
- Updated dependencies [c27d3c1]
- Updated dependencies [e8f6909]
- Updated dependencies [f4a9013]
- Updated dependencies [d65bbde]
- Updated dependencies [e8f6909]
- Updated dependencies [c27d3c1]
- Updated dependencies [126c0f1]
- Updated dependencies [654ba38]
- Updated dependencies [6a72a32]
- Updated dependencies [3eb2467]
- Updated dependencies [5b1a134]
- Updated dependencies [23d4b86]
- Updated dependencies [18c9469]
  - @walkeros/core@4.2.0
  - @walkeros/collector@4.2.0

## 4.1.2

### Patch Changes

- @walkeros/collector@4.1.2
- @walkeros/core@4.1.2

## 4.1.1

### Patch Changes

- Updated dependencies [b0279ee]
- Updated dependencies [b0279ee]
- Updated dependencies [0b7f494]
  - @walkeros/core@4.1.1
  - @walkeros/collector@4.1.1

## 4.1.0

### Minor Changes

- 13aaeaa: `Source.Context` no longer exposes `setIngest` or `setRespond`.
  Server sources handling concurrent inbound requests must call
  `context.withScope(rawScope, respond, body)` to bind per-request ingest and
  respond. Browser and other single-scope sources keep working without changes.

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
- Updated dependencies [6cdc362]
- Updated dependencies [e800974]
- Updated dependencies [e800974]
- Updated dependencies [058f7ed]
- Updated dependencies [28a8ac2]
- Updated dependencies [fd6076e]
  - @walkeros/core@4.1.0
  - @walkeros/collector@4.1.0

## 4.0.2

### Patch Changes

- Updated dependencies [a6a0ea7]
  - @walkeros/core@4.0.2
  - @walkeros/collector@4.0.2

## 4.0.1

### Patch Changes

- 70e4d89: Fix events being silently dropped when posted via
  `navigator.sendBeacon`. The browser forces
  `Content-Type: text/plain;charset=UTF-8` for beacon requests even when the
  payload is JSON, which previously caused the express middleware to skip body
  parsing and the GCP Cloud Functions handler to treat the body as an opaque
  string, both falling through to an empty-event push. Express now accepts
  `text/plain` bodies through `express.json()`, and the Cloud Functions handler
  attempts `JSON.parse` on string bodies before classifying the request.
- Updated dependencies [cb265eb]
- Updated dependencies [381dfe7]
- Updated dependencies [1524275]
- Updated dependencies [03d7055]
  - @walkeros/collector@4.0.1
  - @walkeros/core@4.0.1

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
  - @walkeros/collector@4.0.0

## 3.4.2

### Patch Changes

- @walkeros/collector@3.4.2
- @walkeros/core@3.4.2

## 3.4.1

### Patch Changes

- Updated dependencies [12adf24]
- Updated dependencies [75aa26b]
  - @walkeros/core@3.4.1
  - @walkeros/collector@3.4.1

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
  - @walkeros/collector@3.4.0

## 3.3.1

### Patch Changes

- Updated dependencies [b10144a]
- Updated dependencies [206185a]
- Updated dependencies [50e5d09]
- Updated dependencies [32ff626]
  - @walkeros/collector@3.3.1
  - @walkeros/core@3.3.1

## 3.3.0

### Patch Changes

- Updated dependencies [2849acb]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
  - @walkeros/core@3.3.0
  - @walkeros/collector@3.3.0

## 3.2.0

### Minor Changes

- f47d251: Accept non-JSON POST bodies in all server sources

  Server sources no longer reject non-JSON bodies with HTTP 400. Instead, they
  push an empty event `{}` to the collector, enabling `source.before`
  transformers to process raw input via ingest. Raw body is available through
  ingest mapping (e.g., `"rawBody": "body"`).

### Patch Changes

- Updated dependencies [eb865e1]
- Updated dependencies [c0a53f9]
- Updated dependencies [8cdc0bb]
- Updated dependencies [f007c9f]
- Updated dependencies [bf2dc5b]
- Updated dependencies [da0b640]
- Updated dependencies [a5d25bc]
- Updated dependencies [9a99298]
- Updated dependencies [884527d]
  - @walkeros/core@3.2.0
  - @walkeros/collector@3.2.0

## 3.1.1

### Patch Changes

- @walkeros/core@3.1.1
- @walkeros/collector@3.1.1

## 3.1.0

### Minor Changes

- 956c337: Add createTrigger following unified Trigger.CreateFn interface. Step
  examples updated with trigger metadata.

### Patch Changes

- Updated dependencies [a9149e4]
- Updated dependencies [dfc6738]
- Updated dependencies [966342b]
- Updated dependencies [bee8ba7]
- Updated dependencies [966342b]
- Updated dependencies [df990d4]
  - @walkeros/collector@3.1.0
  - @walkeros/core@3.1.0

## 3.0.2

### Patch Changes

- @walkeros/core@3.0.2

## 3.0.1

### Patch Changes

- 86c81d1: Add default export to server-transformer-fingerprint and exports
  metadata to multi-service packages for bundler named import support
  - @walkeros/core@3.0.1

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

## 2.1.1

### Patch Changes

- Updated dependencies [fab477d]
  - @walkeros/core@2.1.1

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

## 2.0.1

## 1.0.5

### Patch Changes

- Updated dependencies [a4cc1ea]
  - @walkeros/core@1.3.0

## 1.0.4

### Patch Changes

- Updated dependencies [7ad6cfb]
  - @walkeros/core@1.2.2

## 1.0.3

### Patch Changes

- Updated dependencies [6256c12]
  - @walkeros/core@1.2.1

## 1.0.2

### Patch Changes

- Updated dependencies [f39d9fb]
- Updated dependencies [888bbdf]
  - @walkeros/core@1.2.0

## 1.0.1

### Patch Changes

- Updated dependencies [b65b773]
- Updated dependencies [20eca6e]
  - @walkeros/core@1.1.0

## 1.0.0

### Major Changes

- 67c9e1d: Hello World! walkerOS v1.0.0

  Open-source event data collection. Collect event data for digital analytics in
  a unified and privacy-centric way.

### Patch Changes

- Updated dependencies [67c9e1d]
  - @walkeros/core@1.0.0
