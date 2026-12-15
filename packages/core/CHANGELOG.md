# @walkeros/core

## 4.11.0

### Patch Changes

- a6950ee: Core publishes a strict schema for a package's `vendor.json`, the
  vendor facts a step relies on with their sources, and the conformance kit
  checks a package's `vendor.json` against it.

## 4.10.1

### Patch Changes

- 6c1fe92: The default contracts (`defaultContracts`) add `content click`, a
  reader's click on a piece in a list, with the piece's `id` required and its
  `type`.
- b379c81: Package lookups accept only valid npm package names and version specs
  and refuse anything else before a request is made. Each package file read is
  limited to 1 MiB; a larger file fails the lookup with a message naming the
  limit.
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

## 4.10.0

### Minor Changes

- 61030f8: `status.destinations[id].count` and `status.out` count delivered
  events, one per event for a single push, a batch and a before-chain fan-out
  alike. A rule's `ignore: true` now counts in
  `status.destinations[id].ignored`, and `skipped` counts consent skips only.
  `status.dropped` also holds the routine drops at the source and collector
  positions (`consent`, `ignored`, `stopped`), and `destinations[id].latency` is
  a delivery latency histogram (`LATENCY_BOUNDS_MS` and `latencyBucket` are
  exported by `@walkeros/core`).

  Migration:
  - An alarm that sums every entry of `status.dropped` now fires on intended
    drops. Read the `queue` and `dlq` counters for buffer overflow.
  - A consumer that read `skipped` for rule ignores reads `ignored`.
  - A destination's counts, failure lines and cause steps sit under `config.id`,
    else its key. A destination whose `config.id` differs from its key now
    counts everything under the id.
  - A destination-level drop (a `before` chain drop, a cache hit) is still
    counted nowhere.

- 61030f8: `startFlow({ observe })`, or `collector.observe` in a flow file,
  starts the Observe reporter: `usage` posts counters, gauges and issues every
  `interval` (10 to 300 seconds, default 60), and `preview` posts one row per
  event and per destination outcome, as NDJSON with a Bearer token. It is never
  awaited on the event path, and a failing report is one ERROR line a minute. A
  production web bundle carries no reporter; only a preview build, whose browser
  wrap is given `observe: { preview: { url, token } }`, does. On the minimal
  flow that build grows by 16,064 bytes raw and 6,308 gzipped. `walkeros push`
  and simulate send nothing.

  Migration:
  - `Logger.Config.mask` is optional and `Logger.Instance.mask(text)` is
    required. A logger built by hand needs a `mask`; `mask: (text) => text` is
    enough.
  - `createBatchedPoster` posts rows of any shape and returns
    `{ push, flush, send, dropped }`; its versioned envelope, `onError` and
    `onStatus` are gone, and `onResult` says whether a post was a page leave's
    `keepalive` one. A page-leave body is at most `KEEPALIVE_BODY_BYTES`
    (16,384).
  - `redactLine` is exported from `@walkeros/core` too (`scrubSecrets` stays in
    `@walkeros/core/node`). Both mask every `wos_` token and the credential
    after `Bearer` or `Basic`.
  - `FlowState.seq` and `'sampled_out'` are removed from `skipReason`; nothing
    set them.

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

- e3744e4: The Observe usage report carries the memory, CPU time and event loop
  delay of the process that runs the flow, as `runtime` rows. `runneros` fills
  them every 10 seconds through the new `status.runtime`
  (`Collector.RuntimeStatus`); a collector without such a host sends none, and a
  flow that reports changes no option.
- 425c9b0: Runners, scripts and CI now connect to the walkerOS app with one
  credential in `WALKEROS_CREDENTIAL`: pair a runner on its flow part's
  Self-hosted tab, or create an automation under Account, and the auth host
  shows it once. The credential itself is never sent: it buys short-lived tokens
  bound to its key, and a runner signs its requests when the auth server cannot
  be reached, so it keeps serving. `walkeros auth token` prints a 1-hour bearer
  token of an automation for `curl`.

  Migration: `WALKEROS_TOKEN` and `WALKEROS_DEPLOY_TOKEN` are gone, and so are
  `runneros start`'s `--flow-id` and `--project` and its `WALKEROS_APP_URL`,
  `WALKEROS_PROJECT_ID`, `WALKEROS_FLOW_ID` and `WALKEROS_DEPLOYMENT_ID`, the
  CLI's `resolveAccessToken` and the runner's `resolveRunToken` and
  `resolveAppUrl`; set `WALKEROS_CREDENTIAL` from a pairing or an automation.

### Patch Changes

- 527c632: The shutdown waits for pushes in flight, and a push that arrives
  after it began answers `ok: false` with the retryable reason `shutting-down`.
  Pushes still running at the deadline make the command answer `ok: false` with
  the reason `timeout`. Core gains the runner's release contracts. walker.js
  grows by 531 gzip bytes (41,545 to 42,076, gzip level 9) for this standard
  shutdown behaviour.
- 0af174a: `getCurrencyMinorUnits` returns the ISO 4217 minor unit of a currency
  code, such as 2 for EUR, 0 for JPY and 3 for KWD, and nothing for a code that
  is not on the ISO list. Destinations that send amounts in minor units use it
  instead of the runtime's locale data, which differs from ISO for HUF, IDR, COP
  and other currencies.
- 777c48d: Log lines are masked once, and only when they leave the process
  (printed, written to the error file or sent to the app), so masking costs far
  less on a busy flow. Without `--flow-id` the runner keeps no log or error
  ring, as nothing reads them.

  Migration: `onLine` now receives a `TappedLine`, the function form of
  `knownSecrets` is gone, ring entries carry `line`, and
  `PipelineOptions.knownValues` is required.

- 777c48d: A server artifact now names the secrets and environment values its
  flow reads. The runner sets only those names, refuses a reserved or already
  set name, masks every declared value and reports its release. A name the app
  delivers that the flow reads only from code (a `$code:` value, or a package
  that reads `process.env` itself, such as an SDK's default credential name) is
  no longer set. The reserved names include every `LD_` and `DYLD_` name.

  Migration: a name that is both in the environment and in the app now stops the
  boot, so keep one source. App values are now set after the artifact is
  imported and before it starts, so a package that reads such a name at import
  time no longer sees it, while inline code is not affected.

- 6d59900: `runneros remote` takes releases from the walkerOS app with the
  runner's credential, keeps their secret values sealed in its cache and signs
  its flow's ingest writes through the supervisor. `runneros start` no longer
  reads `WALKEROS_FLOW_RELEASE` or `WALKEROS_FLOW_NAME`, since a remote release
  checks its artifact's sha256 before any code runs.
- 6d59900: A remote runner fetches the web files its server release lists and
  replaces them with no restart when a web part is released. A web file is
  checked against its own release before it is placed, and a fetch that fails
  keeps the file that serves.
- 28df061: The Meta, Bing, Pinterest, Snapchat, X, LinkedIn and Criteo server
  destinations leave out an empty value under a key they hash, so an X event
  whose only primary identifier is a blank email or phone, or a LinkedIn event
  whose only one is a blank email, now fails with `missing-input`. Snapchat
  hashes a list item by item, and a list under a key that takes one value (Bing
  `em` and `ph`, Snapchat `external_id`, X `email` and `phone`, LinkedIn and
  Criteo `email`) is left out with an ERROR line. `doNotHash` takes values that
  are already SHA-256 digests and sends them as mapped, validation refuses a key
  the destination does not hash, and Criteo no longer detects digests: use
  `doNotHash: ['email']` for a SHA-256 digest (sent without the `md5` and
  `sha256_md5` keys) and map the raw email instead of an MD5 digest.
- ffd9795: A server flow lists the web flows it serves in `config.bundle.flows`.
  `walkeros bundle`, `flow_bundle` and manifest builds build each one beside the
  server bundle or into its archive, and a manifest can upload each as an output
  of its own. `walkeros validate` checks the listing.
- 777c48d: Shutdown drains within one 8 second deadline. The result names each
  failed destination and whether its flush or its close failed, and the runner
  exits 1 when events were lost or a destination did not close cleanly.

  Migration: set the platform's grace period to at least 10 seconds. Sources
  close first and their close counts toward the 8 seconds, so a source
  `shutdownTimeoutMs` above 5000 takes time from the batch flush.

- f1745d7: A paired runner now signs its writes to walkerOS hosted ingest with
  its own credential key, so a flow needs no ingest token: the usage report
  signs each report when it names no token, and the ClickHouse destination signs
  each insert when its settings set `signed: true`. Any other endpoint or
  ClickHouse keeps its token or credentials as before and is never signed for.

## 4.9.0

### Minor Changes

- fa46337: New core helpers `matchMappingRule`, `getMappingCandidates`,
  `getRequiredConsent` and `checkConsent` (with its `ConsentCheck` type).
  `processEventMapping` takes an optional selected rule, and queued destination
  entries carry the rule they were selected with (`match`). The unused
  `Destination.Push` type is removed.
- fa46337: A mapping rule's `consent` is enforced on top of the destination's:
  matched events wait (web) or are skipped (server) until both are granted; a
  source drops them. Destinations select the rule as the event enters, so
  `before` chains, `state` and `policy` no longer change it; a `before` rename
  onto another rule logs ERROR `rule-not-applied`. walker.js grows about 1.3 KB.

### Patch Changes

- a67546d: The `breaker` description in the destination config now says which
  failures open the breaker: retryable ones such as a network error, a timeout
  or a 429 or 5xx answer, never any other 4xx, a missing setting or a runtime
  failure. The Segment and RudderStack failure examples carry their event
  timestamps in milliseconds.
- 1306d8a: Corrected schema descriptions and type docs: `init: true` marks a
  step as already initialized and skips its `init()`, an open breaker fails
  events with `breaker-open`, a timed-out `on()` handler blocks the destination
  after one more window, a server flow's `observe` block has no effect, and the
  source `ingest` example wraps its fields in `map`.
- 34fd225: The mapping rule descriptions shown in property tables and
  `package_get` now match the behaviour: a `condition` that returns false moves
  on to the next rule, `batch` works only on a destination with `pushBatch`,
  `extend` applies only in `@walkeros/transformer-ga4`'s `settings.mapping`, and
  the `mappingKey` and batch `key` examples are `"product view"`.
- 5313635: A destination package can publish `examples.minimal` from
  `src/examples/minimal.ts` (`MINIMAL_EXAMPLE_FILE`): the settings it needs to
  deliver, credentials named as secrets. `composeQuickstart` from
  `@walkeros/core/dev` turns it into the install line, the integrated code and a
  complete flow reading each credential as `$secret`, and throws when they
  cannot be built. `packageMetaOf` writes a package's `$meta`, a single platform
  as a list.
- 1306d8a: `null` is a valid event value; mapping is unchanged and still skips a
  value that is or contains `null`. `filterValues` keeps `null` and turns a date
  into its timestamp, so MCP `flow_simulate` keeps `null` inputs. A `TypeError`,
  `RangeError` or `ReferenceError` is now a non-retryable `runtime` failure
  instead of `transport`; Node's `fetch failed` stays `transport`. `deepMerge`
  and `clone` ignore `__proto__` keys.
- 5313635: Schema descriptions now match the behaviour: `setup` on destinations,
  stores and flow steps runs only through `walkeros setup`; an event cache's
  `stop` defaults to true on sources, and `update` changes only a source's
  response, on HIT and MISS. They appear in the flow JSON Schema and in MCP.
- 5313635: The source config descriptions of `require`, `setup` and `ingest` now
  match the behaviour: `require` delays only `on()` calls, not init or event
  capture; `setup` runs only through `walkeros setup`; `ingest` resolves against
  the normalized request scope of server sources.
- 5313635: `@walkeros/core/dev` exports `toSerializable`, which turns a value
  into what `walkerOS.json` publishes: functions become `{ $code }` objects with
  their source text, Zod schemas are left out, and everything else is copied.
  The package build and the step example runner both use it, so tests run what
  is published.
- 5313635: The sample events from `getEvent` now use the standard event names:
  `checkout start` replaces `checkout view`, an order carries `tax` and `total`,
  a promotion names its placement `slot`, and product events carry `currency`.
  Order `value` is now the merchandise value: the `order complete` sample goes
  from 555 to 462, and the gross amount charged is `total` (467.22). The
  destination examples read `data.tax`, `data.slot` and the search keys
  `data.term` and `data.results`, and gross fields such as Matomo `grandTotal`
  read `data.total` first, then `data.value`. The CLI ships default event
  contracts for common site types in `examples/contracts/`.
- 34fd225: The `PushResult.error` description now says when it is set: for a
  rejected event or a failure before the destinations. A destination's failure
  is reported in `failed`, under its id with a `reason`, and leaves `error`
  unset.
- 1306d8a: The Fetch `path` setting is described as a single route path that
  `paths` overrides, and it is no longer marked deprecated. The Criteo
  Quickstart uses a numeric `partnerId` placeholder. Type docs now say that an
  open breaker fails events with `breaker-open` and that server bundles target
  Node 20. Example env mocks are typed without casts.
- 5313635: `@walkeros/core` exports the `StepType` type, the kind of a step
  package (`source`, `transformer`, `destination` or `store`), read from
  `STEP_TYPES` on `@walkeros/core/dev`. `StepKind`, `FlowStepType` and `stepId`
  use it, as do the step kinds `resolveExportName` in `@walkeros/cli` and the
  simulate tool of `@walkeros/mcp` take, so the kinds are listed in one place.

## 4.8.2

### Patch Changes

- 2374f54: `logger.throw` only throws and no longer writes a log line; the
  collector writes the one failure line. A rule `condition` that throws fails
  the event instead of falling through. A mapping value without an operator is
  dropped and reported. The wildcard lookup tries exact, `entity *`, `* action`,
  then `* *`, and falls through a tier whose conditions all fail.
- 7e5fc27: A JSON log line above 32 KiB now truncates its message as well as its
  context and sets `messageTruncated: true`, so one oversized line can no longer
  break a log pipeline. Mapping problems report under the step `mapping.<rule>`,
  one line per rule.
- 2374f54: `logger.format: 'json'` prints one JSON object per line on server
  flows, with `severity`, `message`, `time`, `scope` and `context`; errors and
  warnings go to stderr. Web flows reject it. A log handler receives the cause
  code, status, retryable flag and suppressed count as structured fields, so
  lines can be forwarded without parsing.
- 964590a: Tag Mode's `moin` and the preview activator `browserSwapActivator`
  (with `SwapActivatorConfig` and `SESSION_STORAGE_KEY`) moved to
  `@walkeros/web-core`, and `isElementOrDocument` is removed.
  `serializeStoreValue`, `deserializeStoreValue` and `StoreCodecError` moved to
  `@walkeros/core/node`. `getFlowSettings` reads `$env` only from the `env` you
  pass it, never from `process.env`. Errors keep `cause` in every browser.
- 4100ede: `getEvent` returns the same event on every run: a fixed timestamp and
  an id derived from the event name. It accepts only standard event names, so a
  typo no longer compiles; `createEvent` builds any other event and uses the
  same fixed default timestamp. `order complete` carries the order amount as
  `data.value` instead of `data.total`, and the package examples read
  `data.value`.
- 2374f54: New `StepError` carries a code, an HTTP status and `retryable`;
  `acknowledge(result)` tells a producer to ack, retry or reject a message, and
  `reportCause` writes one failure line per cause. `SendResponse` is `{ data }`.
  An `init` of a destination, transformer or store can no longer return `false`:
  throw a `StepError`, and untyped `false` fails with `not-ready`.
- 2374f54: Flow validation now rejects unknown keys in step `config`,
  destination and store entries, the `collector` block, inline `code` and
  contract rules, mapping keys with no effect at their position, values without
  an operator or with two producers, and malformed whole-value references.
  Inline code may define `pushBatch`, `on` and `destroy`. Strict `$flow` treats
  an empty value as unresolved.
- 15eb7b2: The error for an empty `$flow` reference names only the setting to
  fill in; it no longer suggests a `walkeros deploy` command.
- 33a2779: `$flow` references now accept flow names with a hyphen, such as
  `$flow.tracking-server.url`.
- 33a2779: Tag Mode's loader now hears the app's call on sites that block
  messages from origins they do not know.

## 4.8.1

### Patch Changes

- 1062e99: walker.js and every web bundle the CLI builds now carry the Tag Mode
  loader, `moin()` from `@walkeros/core`. It stays idle unless the walkerOS app
  opens your page for Tag Mode (`?elbMoin`), then loads the Tag Mode script from
  `cdn.walkeros.io`. Without that host in your CSP's `script-src`, it loads
  nothing (a `'strict-dynamic'` policy admits it through walker.js's nonce).

## 4.8.0

### Minor Changes

- 421233d: `format: true` now accepts extra keys on `user` and `source` (custom
  user attributes, GA4 transformer fields, a previous validate verdict), as the
  types always allowed. `user.optout` is typed as a boolean. Unknown top-level
  fields and wrong types still fail.

### Patch Changes

- 7132619: The `context` of `getMappingValue` now requires `collector` in its
  type (`Mapping.ValueContext`), matching the runtime, which already threw
  without one.
- 5593d7b: A failed async cache write no longer escapes as an unhandled
  rejection on pages that replace the global `Promise`, and a `* *` mapping
  rule's condition runs once per event instead of twice. A transformer with
  `code` or `package` that declares both `config.mapping` and `mapping` now gets
  a warning naming both.

## 4.7.2

### Patch Changes

- 98398fe: An async mapping rule `condition` is now awaited, in rule order, so a
  condition that resolves to `false` no longer matches. A condition that throws
  is logged and counts as no match. New `isThenable` helper export.
- 98398fe: MCP tool results are always an object: `mcpResult` answers a list as
  `{ items }` and a bare value as `{ value }` instead of a bare or spread array,
  and `project_manage list` always answers `{ projects }`.
- ff23953: The MCP setup-mapping prompt, the MCP instructions, the schema
  descriptions and the flow-complete example no longer claim that a mapping
  rule's `consent` gates events. A rule's `consent` is not enforced yet; to
  require consent for a destination, set `consent` in the destination's config.
- 98398fe: A code-less transformer now runs its `config.mapping` (it wins over
  the step-level `mapping`), and a flow bundle keeps a code-less transformer
  whose only mapping or state sits in `config`. Init warns about every mapping
  field that does nothing in a transformer, rules in array form included, about
  a mapping next to `code` or `package`, which never runs, and about a
  step-level `mapping` that `config.mapping` overrides; `validateFlowStructure`
  reports the same warnings. New exports: `getTransformerMapping`,
  `getTransformerMappingWarnings`.
- 98398fe: `startFlow` now types each step by the package passed as `code`, so
  settings, mapping rule settings and `env` keys autocomplete and an unknown
  setting is a type error; steps without typed code stay as loose as before. The
  Storybook addon no longer passes a `session` setting the browser source never
  had.

## 4.7.1

### Patch Changes

- 0635330: Adds build-time flags that let a bundler leave unused features out of
  a browser bundle. Nothing changes when they are not set.
- 91e9aeb: A `consent` key on a `loop` item neither unlocks nor holds back a
  value inside that loop; the event's consent decides. This applies to
  destination, source and state mappings alike.

## 4.7.0

### Minor Changes

- 74821ed: Inside an array, a transformer's own `next` runs right after it, then
  the array continues. `many` works in every chain field, each match becoming a
  copy with a derived `event.id`. Unknown transformer ids warn and the chain
  continues, and a throwing transformer counts in `status.failed`. `walkChain`
  and `extractTransformerNextMap` are no longer exported.
- 06b498a: `walkeros bundle --manifest <url|path>` builds every artifact a build
  manifest lists and uploads each one with a result. Declare build values in
  `config.bundle.env`; they must be literal strings and supply `$env` in web
  bundles. Step packages, overrides and their dependencies must now come from
  the npm registry: git, file and URL specs are rejected.
- 74821ed: New `collector.next`: a transformer chain run once per event before
  the destinations; a `stop` there drops it for all of them. Routes in every
  chain field can drop an event with `{ stop: true }`, optionally gated by
  `match`. A route `match` reads `{ ingest, event }` when the event reaches it.
  New `getRouteGraph`; `getNextSteps(spec, root)` requires its root.
- 64b06de: Packages with several exports, such as the GCP and AWS sources and
  destinations, now publish a settings schema per export. `walkeros validate`
  and MCP `package_get` use the schema of the export a step imports. Pub/Sub,
  BigQuery, SNS and SQS steps pinned to this release or later are checked
  instead of skipped; older pins still report a skip.
- 4b4937f: `getFlowSettings` throws a typed `FlowCycleError` for `$flow` and
  `$var` cycles, with `code` (`FLOW_CYCLE` or `VAR_CYCLE`) and the `chain` of
  names; the message is unchanged. `validateFlowConfig` reference warnings now
  carry the path of the value that holds the reference, and an unresolvable root
  `contract` is an error at `contract`.
- 74821ed: `anonymizeIP` now handles IPv6 (first 48 bits) and IPv4-mapped
  addresses; `getHashServer` takes an optional HMAC `key`. The fingerprint
  transformer works with just `{ salt }`: it hashes the anonymized IP, reduced
  user agent and site, rotated daily. Hashes change once on upgrade;
  `rotate: "none"` keeps them stable. A missing salt warns.
- 74821ed: A flow's own log lines now go through the CLI logger: its debug lines
  need `--verbose`, and they go to stderr with `--json`. Version numbers are no
  longer masked as tokens, so `walkeros deploy` shows the image tag and
  `bundle --stats` shows package versions. Paths under the system temp directory
  print as `$TMPDIR/...`.
- 74821ed: A mapping value runs exactly one producer, in the order `loop`,
  `map`, `set`, `key`, `fn`, so a `fn` next to a `key` is ignored. A `loop` over
  a non-list yields the `value` fallback. A mapping or `policy` entry that
  resolves to nothing removes the field. The validate transformer never throws
  and `pass` mode keeps such events.
- 06b498a: `walkeros run` is removed. Build with `walkeros bundle`, then start
  the artifact with `runneros start dist/flow.mjs` from the new
  `@walkeros/runner` package, which the `walkeros/flow` image now runs. The CLI
  no longer depends on `express`, `cors` or `p-limit`. New `@walkeros/core/node`
  entry with the Node-only logger, redaction and temp-path helpers.
- 74821ed: Simulate and push output, CLI and flow logs, and the MCP
  `flow_simulate` and `flow_push` results mask the values of secrets a flow
  references, also inside JSON strings, numbers and URLs. `scrubSecrets` takes
  `known`, the CLI logger `knownSecrets`, and `scrubJson` replaces
  `maskKnownNumbers`. MCP `flow_push` and `flow_simulate` read their config
  once; a config that cannot be read stops the run.
- 74821ed: `walkeros push --simulate` prints each step's mapping and vendor
  calls (`simulations` in `--json`) and reports init or push failures. New
  flags: `--ingest`, `--consent` (MCP `state.consent`), `--command` for command
  examples, `--simulate collector.default` and `--mock collector.next.<id>`. A
  destination that sent nothing says why in `skipped`. `toPrintable` is
  exported.
- 74821ed: Simulate records every vendor call through one recorder, `observeEnv`
  from `@walkeros/core`, and runs offline: BigQuery, Data Manager and the
  Sheets, GCS and S3 stores reach the network through `env`. Client and `Env`
  types of BigQuery, Firehose, PostHog, SQS and Pub/Sub are structural.
  `@walkeros/cli` exports `resolveExportName` and `selectDevExamples` and drops
  `findExample` and `compareOutput`.
- 74821ed: `state` paths resolve against `{ event, ingest }` and need an
  `event.` or `ingest.` prefix; a `get` can write into `ingest`, and an
  unresolvable key warns. Every step field now survives bundling: transformers
  with only `state` or `mapping`, and code steps with `cache` or `state`, were
  silently dropped before. `buildCacheContext` is renamed `createMappingRoot`.
- e860006: `state` gains `mapping` to shape what a lookup returns or a write
  stores, merged into the target. An undeclared `state.store`, or a `file: true`
  store, is now a validation error in `walkeros validate` and deploy preflight;
  at runtime the entry logs an error or is skipped with a warning. The s3 and
  gcs stores report their `file` mode.
- 74821ed: An unknown `$var` or `$store` now fails `walkeros validate`, as it
  fails the bundle. References resolve per flow, and `description` text is never
  read as a reference. A dangling contract `extend`, an unknown `$contract` on a
  validate step, or a contract cycle is an error. Contracts bind only on
  validate steps. Malformed references and unknown or shadowed routes warn.
- 4f89234: Web builds now assign the collector to the global named in
  `config.settings.windowCollector`, default `walkerOS`. Before,
  `walkeros bundle` ignored the setting. It accepts a name or a `$var`/`$env`
  reference; the resolved name must be a valid, non-reserved JavaScript
  identifier, or the build and `walkeros validate` report an error.

### Patch Changes

- 74821ed: Simulate starts only the simulated step, and a simulated transformer
  continues through its `next`. Source simulations list the commands a source
  issues as `elb` calls; `--page-url` sets the web page. Express flows need no
  port. Packages with several exports use per-export examples and mocks, and a
  destination without a mock env is refused instead of calling the vendor.
- 74821ed: `walkeros validate` reports a missing or non-JSON input as exit 3,
  like `--path`, `--flow` or `--offline` with a non-flow `-t`. Unknown keys on
  destinations and stores warn (`UNKNOWN_KEY`), as does
  `@walkeros/store-memory`. `--path` ignores `uri` and email formats. The Flow
  JSON Schema adds `config.observe` and drops step-level `validate`; the
  Usercentrics schema lists `apiVersion` and `v3EventName`.

## 4.6.1

## 4.6.0

## 4.5.0

### Minor Changes

- 63845bb: The Express source's `async` option now resolves per HTTP method: a
  boolean still applies to the whole source, and a record like `{ "GET": true }`
  or `{ "POST": false }` overrides one method while the other keeps its default.
  The default changed: GET is now synchronous, so a step such as the file
  transformer or a cache can serve real content instead of the tracking GIF,
  while POST keeps the fast respond-first acknowledgement. To restore
  respond-first GET set `async: true` or `async: { "GET": true }`; configs that
  set `async: false` only to fix asset serving can drop it.

### Patch Changes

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

## 4.4.0

### Minor Changes

- 393b942: Journeys now assemble per event: one journey per event, identified by
  that event's id, with the run trace carried as a handle so every event of one
  page load or container run still groups together. A `$flow` crossing that
  decodes into several events yields one journey per event, linked by
  `parentEventId`, instead of folding them into a single row. A new optional
  `unattributed` summary reports records the assembly could not attribute to any
  event instead of dropping them silently.
- 034b1de: Events pushed before the collector runs are now held and replayed at
  run instead of being dropped, bounded by `queueMax`. `walker init <element>`
  re-fires load triggers for already-tracked elements, restoring the SPA re-init
  pattern. Queue sources start consuming at run and no longer acknowledge
  messages the pipeline did not accept.
- d00e2bd: A source's `env` is now unambiguously the author's dependency bag:
  the collector-provided `push`, `elb`, `command`, `logger` and `sources` always
  win, so setting them in `env` has no effect. Sources that need the pipeline to
  end elsewhere declare the new `terminus`, which receives the raw event and
  skips the pipeline entirely; previously an `env.push` silently replaced the
  pipeline's end and disabled some, but not all, of its stages, and flows that
  set it should move to `terminus`. Stored flows now also reject unknown keys on
  a source entry at validation instead of silently ignoring them.

### Patch Changes

- 6c89afb: Fixed journey assembly dropping records when several runtime
  instances (page reloads, container restarts) reported overlapping sequence
  numbers. Every instance's records now survive into journeys and gap detection
  stays truthful. Each journey hop also carries the `release` of the runtime
  that produced it.

## 4.3.2

## 4.3.1

### Patch Changes

- f2030ab: Push results now report when an event was intentionally dropped by a
  transformer chain, via a new `PushResult.dropped` flag, instead of a drop
  looking identical to a normal delivery. The chain result also names which
  transformer stopped the chain (`ChainResult.droppedBy`), and the collector
  logs the drop at debug level.
- 2d6ab82: Connect a running flow to an observation session and watch its live
  events from web, server, or bundled runtimes. Commit only a public observer
  URL and project binding; the per-session credential arrives out-of-band, so no
  secrets land in code or artifacts. Ingest posts carry a versioned envelope
  with release provenance, and `walkeros observe start` opens sessions from the
  terminal.

## 4.3.0

### Minor Changes

- e01036e: Unknown walker commands now log a warning and return `ok: false`
  instead of silently succeeding. The elb function is exposed as
  `collector.elb`, a new required field on `Collector.Instance`, replacing the
  internal `sources.elb` pseudo-source.
- e01036e: Flow observation records now carry per-event journey correlation: a
  W3C `traceparent` links a web send to the server flow that receives it, plus
  the originating source id and a monotonic sequence that makes dropped
  telemetry visible. At trace level, destinations can opt in to recording their
  outgoing vendor calls.
- 98801c9: Flow observation records now assemble into per-event journeys
  spanning web and server flows, each hop showing input, output, and status,
  with loss flagged; the `observe_journeys` MCP tool exposes the same journeys
  to agents. Batching destinations now emit per-event records, and live-web
  vendor calls are captured when a destination reaches its callable through
  `getEnv`, though batched sends stay uncaptured.
- f8408fd: Preview links are now app-signed and bound to your site's origin,
  verified locally in the bundle with no server round trip. Bundles that support
  preview activation import a new `browserSwapActivator` from `@walkeros/core`.
  The CLI wrap step's `preview` option replaces `previewOrigin`/`previewScope`,
  and a new `previewGrantTargets` option lets a preview forward its grant to
  server-bound destinations too.
- 907eed0: Observe-session activation URLs now carry a companion
  session-forwarding grant (`elbPreviewSession`). The browser activator stores
  it alongside the activation grant, and seamed preview bundles use it to
  forward events to the session container — so one preview link shows web and
  server journeys together.
- 9506e3e: Events now carry per-flow config provenance on
  `event.source.release`, a flow-name to release map that accumulates as an
  event crosses flows (web capture to server processing), so a delivered event
  shows which config handled it. The collector no longer stamps `source.version`
  (external source emitters may still set it). In this first version, aws and
  gcp crossings are not yet covered.

## 4.2.1

### Patch Changes

- 5cbcd23: Simulation step results gain an optional `mappingKey` field reporting
  the entity-action key of the mapping rule a destination matched during
  simulation. The field is additive and present only when a rule matched.
- 31c6858: `getId` now draws from the platform's cryptographic random source
  (`crypto.getRandomValues`) when available, with unbiased character sampling
  and a `Math.random` fallback. Session and device ids generated by the session
  source are now longer for a much wider collision margin.
- d1b41ca: The collector now stamps a run-scoped trace id (`event.source.trace`)
  and a per-run sequence number (`event.source.count`) onto every event, minted
  fresh on each `run`. These group all events of a page load or run and are
  preserved unchanged when events are forwarded from web to server, giving a
  stable correlation id across the pipeline. Adds `getTraceId`, and `getSpanId`
  now uses the cryptographic random source.
- 0a8a08b: Add an optional `async` option to the source config
  (`Source.Config.async`) for respond-first acknowledgement on
  response-producing server sources. The express source now reads `config.async`
  (default `true`): a 2xx response means the event was accepted, not yet
  delivered.
- 8afb7cc: Add an optional `reportError` callback to the step context so any
  source, transformer, store, or destination can report an out-of-band error
  (for example from an SDK's event emitter) into the pipeline's failure
  handling. Add an optional per-destination `breaker` config to skip a
  destination after repeated transport failures.

## 4.2.0

### Minor Changes

- e8f6909: Add an optional, strictly-typed `config.credentials` field to
  destinations, stores, and sources. Service-account credentials now configure
  under `config.credentials`, validated per package and resolved from `$env`.
  The package-specific `settings.credentials` still works but is deprecated, so
  move credentials to `config.credentials`. The raw `settings.<sdk>` passthrough
  (e.g. `settings.bigquery`) is unchanged.
- 654ba38: Trace telemetry now activates at runtime by polling the deployment's
  trace window, so web and server flows start and stop full-payload recording
  without a redeploy. A future trace window upgrades a flow to full inbound and
  outbound recording, and a null or past window reverts to the flow's `observe`
  baseline and self-expires.
- 6a72a32: Source simulation gains a `collector` step that runs the real
  collector enrichment and returns the fully enriched event. Transformer
  simulation now accepts an optional raw `ingest` so request decoders like GA4
  can be tested standalone by supplying a `url`. The `flow_simulate` MCP tool
  accepts the new collector step and the transformer `ingest` input.
- 23d4b86: New `@walkeros/transformer-validate` transformer validates events
  against JSON Schema contracts. It runs in both web and server flows, supports
  strict and pass modes, and writes the verdict and error list to configurable
  paths so you can gate or observe event quality.

  The declarative per-step `validate` field on sources, transformers, and
  destinations is removed. Define event shapes in the top-level `contract` and
  enforce them at runtime by adding a `transformer-validate` step that
  references them via `$contract.<name>`; `format: true` still checks an event
  is a valid `WalkerOS.PartialEvent`. Design-time validation now checks step
  examples against the resolved contract.

### Patch Changes

- 76d32c1: Batched destination delivery now reports failures. A batch push that
  fails (including BigQuery row errors) is routed to the dead-letter buffer and
  counted as failed instead of being silently dropped, and graceful shutdown
  waits for in-flight batches to finish. Also fixes a shutdown timer that could
  delay process exit, and makes a zero millisecond batch wait (`batch: 0`)
  correctly enable batching.
- 908d6f0: Promote chain, route shape, and reference scanner helpers to the
  public surface so app and tooling can resolve transformer chains, probe route
  shapes, and discover `$flow.` references without reaching into internal
  modules:
  - collector: re-export `walkChain` (resolve a transformer chain start into the
    ordered step IDs) and `extractTransformerNextMap` (read static next-links
    from a `Transformer.Transformers` map).
  - core: re-export `isRouteArray` and `isRouteConfigEntry` (the canonical shape
    probes for `Transformer.Route`) and add `scanFlowRefs(value, into?)`, which
    walks any value (string, object, array) and returns every `$flow.<name>`
    reference found, including refs nested inside `$code:` snippets.

- f4a9013: Fix `$flow` reference scanning to match the resolver's name grammar,
  so names with leading digits or hyphens no longer produce false-positive
  references.
- d65bbde: `FlowState` records can now carry an optional `platform` field
  (`'web' | 'server'`) identifying the runtime that produced the state.
  Observers can use it alongside `flowId` to correlate telemetry across web and
  server runtimes of the same flow.
- e8f6909: Documentation fix: server source `config.ingest` examples now use the
  `map` operator with direct request field paths instead of a bare object. A
  bare object like `{ url: 'req.url' }` is silently inert, so the ingest stayed
  empty and downstream `ingest.*` fields never resolved. Affects package hints,
  READMEs, the core source type docs, and the bundled CLI example.
- c27d3c1: Request caching now persists structured HTTP responses, including
  binary bodies (`Buffer`, `Uint8Array`, `ArrayBuffer`), to byte/string store
  backends (filesystem, S3, GCS, in-memory) and honors TTL. Previously, caching
  a response could crash the process or never populate, and entries never
  expired. Cached values now round-trip safely (binary bodies decode back as a
  `Buffer`) and expire correctly instead of serving stale content after a
  redeploy.
- 3eb2467: Add a declarative `state` block for `get`/`set` against a store,
  replacing `$code:` for simple fetch and stash. Available on source,
  transformer, and destination steps; defaults to an in-memory store.
- 5b1a134: Stores now use one structured value type with binary (`Uint8Array`)
  as a first-class leaf, serialized by a shared codec. A new `file: true` store
  option serves byte-exact assets such as walker.js (default is structured
  key-value). TTL is owned by the cache layer, not the store. Sheets is
  structured-only and rejects `file: true`.
- 18c9469: Flow validation now scopes the "web flows cannot reference a managed
  secret" check per flow. A multi-flow config where a web flow forwards to a
  server flow that holds a `$secret.` reference now validates cleanly, instead
  of the server flow's secret being wrongly flagged against the web flow.

## 4.1.2

## 4.1.1

### Patch Changes

- b0279ee: Rename the contract inheritance key from `extends` to `extend` for
  consistency with the rest of the flow config vocabulary. Contracts that
  inherit from another named contract now use `"extend": "<name>"`.
- b0279ee: Add `extend` and `remove` to mapping rules. `extend` deep-merges a
  partial rule onto a package-shipped default (a `null` value clears an
  inherited field); `remove` strips fields from the produced payload. Rules
  without either keyword keep the existing replace behavior.
- 0b7f494: The collector exposes `observers: Set<ObserverFn>` so any subscriber
  can watch every step of the pipeline. Each source, transformer, destination,
  and store call emits a `FlowState` record with timings, mapping match, consent
  state, and skip reasons. `createTelemetryObserver` from `@walkeros/core`
  batches emissions to an HTTP endpoint, and the CLI runtime picks up the
  `traceUntil` flag from its heartbeat so trace mode toggles take effect without
  a redeploy.

## 4.1.0

### Minor Changes

- e155ff8: Cache reads through `checkCache` are now correct against async stores
  (filesystem, Redis, any store with an async `get`). Previously a custom async
  store could silently miss the cache.

  `checkCache` returns a Promise. External callers must add `await`.

- e155ff8: Collector and destination buffers are now size-bounded with FIFO
  drop-oldest eviction. Defaults: collector `queueMax: 1000`, destination
  `queueMax: 1000`, destination `dlqMax: 100`. Set either knob to override per
  scope. Drop counts surface in `collector.status.dropped` and
  `collector.status.destinations[id]`.
- b276173: **Breaking:** `code: "<exportName>"` is no longer accepted on any
  step. Replace with `import: "<exportName>"` alongside `package`.

  **New:** Every step (source, transformer, destination, store) accepts
  `import?: string`. With `package`, it selects a named export. `package` alone
  still loads the default export. Inline code stays
  `code: { push, type?, init? }`. Empty steps are valid no-ops. `flow_validate`
  and the CLI bundler raise `OBSOLETE_CODE_STRING` on the legacy shape with a
  precise rename hint.

- dd9f5ad: Pass-through transformer steps + closed-schema validation.

  **Validation:** `validateTransformerEntry` in `@walkeros/core` is now the
  single source of truth. Bundler, `flow_validate`, and collector runtime all
  delegate. Closed schema: unknown top-level keys are errors. `code` + `package`
  together is a `CONFLICT`.

  **Pass-through steps:** A transformer entry with no `code` and no `package` is
  valid; the collector synthesizes its push. Three variants:
  - before/next chain only (named hop)
  - cache only (e.g. dedup)
  - mapping only (event-to-event transform via `Mapping.Config`)

  **Mapping at the transformer position:** new `mapping?: Mapping.Config` field
  on `Transformer.Config` / `InitTransformer`. Same shape as
  `Destination.Config.mapping`, event-to-event semantic. `data` / `silent` are
  ignored at the transformer position with a one-time warning.

  **Engine tag:** synthesized instance now uses `type: 'pass'` (was `'path'`).
  Hard cut.

  **Runtime fixes:**
  - `compileNext` handles mixed-shape `next` arrays (`["a", { case }]`) via a
    new `'sequence'` variant.
  - A destination's `before` referencing a pass-through transformer now walks
    that transformer's own `before` / `next`.
  - `cache.stop: true` at a pre-collector transformer halts the pipeline
    (matches `cache.mdx`).

  **Migration:** Typo keys on a step now fail validation.
  `instance.type === 'path'` consumers must read `'pass'`. `runTransformerChain`
  consumers should branch on the new `stopped` flag.

- adeebea: Route grammar: rename `case` to `one` (first-match dispatch) and add
  `many` (all-match parallel fan-out, pre-collector only). `many` terminates the
  main chain and is rejected at post-collector positions (`destination.before`,
  `destination.next`); use multiple destinations for post-collector fan-out.
  `RouteCaseConfig` is renamed to `RouteOneConfig`; no aliases.
- 13aaeaa: `Source.Context` no longer exposes `setIngest` or `setRespond`.
  Server sources handling concurrent inbound requests must call
  `context.withScope(rawScope, respond, body)` to bind per-request ingest and
  respond. Browser and other single-scope sources keep working without changes.
- e800974: `Status.dropped` is now keyed by stepId, so operators can see at a
  glance which step dropped events. Read with
  `status.dropped["collector"]?.queue` or
  `status.dropped["destination.<id>"]?.queue` / `.dlq`, or build the key with
  the new `stepId()` helper exported from `@walkeros/core`. Breaking change: the
  previous flat shape (`status.dropped.queue` / `.queuePush` / `.dlq`) and the
  per-destination `dropped` field on `DestinationStatus` are removed.
- adeebea: Add `Flow.Store.cache` for store-level caching: read-through +
  write-through wrapper with single-flight dedup, recursive composition via
  `cache.store`, and per-wrapper counters. `CacheRule` is now a discriminated
  union (`EventCacheRule | StoreCacheRule`); schema rejects inert fields in
  store contexts.

  Built-in `__cache` upgraded with LRU, `maxEntries: 10000`, batched eviction,
  and active TTL sweep.

  **Breaking:** `@walkeros/store-memory` is removed. Its logic is absorbed into
  `__cache`. Migration: drop the store declaration, or omit `cache.store` to use
  the built-in tier. `flow_validate` flags legacy references.

- 058f7ed: Add `validateJsonSchema` / `validateEventsJsonSchema` exports for
  step-level validation config, promote the validate and no-`many` route schemas
  to direct exports, and add optional `nodeType` / `subPath` cursor fields to
  `IntelliSenseContext` for context-scoped autocomplete.
- 28a8ac2: Add step-level `validate?` primitive on every walkerOS step.
  `validate:` is a declarative description of validation intent, like `cache` or
  `consent`. Consumers decide how to enforce.

  Restructure `Flow.ContractRule` to a uniform
  `{ extends?, tagging?, description?, events?, schema? }` shape. A single
  agnostic JSON Schema replaces the typed section fields (`globals`, `context`,
  `custom`, `user`, `consent`); standard event field names live inside
  `schema.properties.<name>`. `extends` resolves `schema` via additive
  deep-merge.

  Contracts are a description and governance concept: tooling, MCP, and humans
  read them. Runtime enforcement is the consumer's call.

- fd6076e: Walker commands `destination`, `hook`, and `on` now take a single
  Init object: `elb('walker destination', { code, config })`,
  `elb('walker hook', { name, fn })`, `elb('walker on', { type, rules })`. The
  previous positional forms and the `{ push }` shorthand are removed; the
  `options` argument is gone from `collector.command`, `addDestination`, and
  `commonHandleCommand`.

### Patch Changes

- e800974: Fix `getByPath` silently returning undefined for objects created in a
  different realm (Node `http.IncomingMessage`, `vm` contexts, worker threads,
  iframes). The internal `instanceof Object` guard is replaced with a
  cross-realm-safe check, so dot-notation paths now extract fields from native
  request objects and other cross-realm sources.
- 1a8f2d7: Fix `resolveContracts` so a child contract that uses `extends`
  inherits the parent's `tagging` when it does not redeclare it. Previously the
  parent's `tagging` was silently dropped, which corrupted contract version
  tracking for anyone building on a base contract.
- 1a8f2d7: Flow v4 routing & cache cleanup.

  **Cache:**
  - `cache.full` is renamed to `cache.stop`. Search-and-replace.
  - `cacheRule.match` is now optional. Omitted means always-match. The literal
    `'*'` is dropped from the schema and the TypeScript types; `compileMatcher`
    still tolerates the string at runtime for migration.
  - New `cache.namespace?: string` field. Omit to write keys directly to the
    store. Same store + same key + same namespace = same cache entry.
  - Implicit per-step namespace prefixes (`s:`, `t:`, `d:`) are removed. If you
    relied on them to separate same-keyed caches across
    sources/transformers/destinations using the same store, set
    `cache.namespace` explicitly.

  **Routing:**
  - Unified recursive `Route` type. A Route is `string | Route[] | RouteConfig`.
  - New `case` operator replaces the legacy `Route[]` first-match shape. The
    legacy shape is compiled as an implicit `{ case: [...] }` for runtime
    compatibility, but new configs should use `case` explicitly.
  - `RouteConfig` is a disjoint union enforced at the TypeScript type level via
    `never` fields: a single RouteConfig sets at most one of `next` / `case`. A
    bare `{ match }` is a gate (pass-through when the match fires, fall-through
    when it fails). JSON Schema validation currently emits `anyOf` and does not
    enforce disjointness at runtime — see follow-up notes.
  - Sequence sugar (`next: [A, B, C]`) is preserved.

  **Path:**
  - A transformer entry with no `code` is a `path` — a code-less passthrough.
    The engine synthesizes `(e) => ({ event: e })`. Use paths to name and share
    `before` chains across destinations. Validation: a path must declare at
    least one of `package`, `before`, `next`, or `cache`.

  **Schema & tooling:**
  - Updated Zod schemas (cache, route, matcher).
  - Updated MCP tool descriptions and resource references.
  - Updated `flow_validate` to enforce the new constraints (`EMPTY_TRANSFORMER`
    error code added).

  **Migration:** Hard cut at the schema/type level. Configs using `cache.full`
  will fail validation — rename to `stop`. Configs using `match: "*"` will fail
  validation — omit `match`. Configs using `Route[]` first-match still work at
  runtime (compiled as implicit `case`) but new configs should use `case`
  explicitly.

  `$schema: "v4"` is preserved. No version bump.

- c60ef35: Remove unused legacy fields `batchFn` and `batched` from
  `Mapping.Rule`. Batch state lives on the destination via `BatchRegistry`,
  never on mapping rules. No runtime impact.
- e800974: Internal pipeline failures in mapping, source startup, transformer
  init, and destination init now log via the scoped logger and increment
  `collector.status.failed`. Previously silent. User-supplied callbacks (mapping
  `condition`/`fn`/`validate`, `on` subscriptions) log on throw but do not
  affect `status.failed`. A source whose `init()` throws now stays
  `config.init === false` instead of being marked initialized.
- e800974: Add typed accessors `Source.getSource`, `Destination.getDestination`,
  `Transformer.getTransformer`, `Store.getStore`. Each takes a collector and a
  step id and returns the registered instance with its declared generic
  recovered, replacing the `Elb.Fn`-collapsed shape that the bag's index
  signature exposes on read.

  Callers (mainly tests and integrations that invoke a step's raw `push` through
  the collector) no longer need `as any` / `as (rawData: X) => ...` casts at
  this boundary. Each helper throws `<Kind> not found: <id>` for unknown ids. No
  runtime behavior change.

## 4.0.2

### Patch Changes

- a6a0ea7: Rename routing types: `NextRule` to `Route`, `Next` to `RouteSpec`
  (Zod schemas and `MatcherNext*` IDs renamed in step). Widen
  `Flow.*.before/next` to `RouteSpec` so `Route[]` conditional routing
  type-checks at the JSON layer. Fix the CLI bundler dropping `Route[]` data via
  a narrowing cast on the inline path. Hard cut, no aliases; flow.json shape
  unchanged.

## 4.0.1

### Patch Changes

- 381dfe7: Add an optional `setup` lifecycle to destinations, sources, and
  stores.

  Each package may now implement `setup?: SetupFn` to provision external
  resources (BigQuery datasets and tables, Pub/Sub topics and subscriptions,
  SQLite tables, webhook registrations, etc.). Setup is triggered only by the
  new `walkeros setup <kind>.<name>` CLI command, never automatically by the
  runtime, push, or deploy. Idempotency, ordering, and error semantics are the
  package's responsibility; the framework provides the type slot, the CLI
  invocation, and a `resolveSetup(value, defaults)` helper.

  `LifecycleContext<C, E>` is the new shared context type used by both `setup`
  and `destroy`. `DestroyContext` remains as a deprecated type alias for one
  minor cycle. The `Types` bundle on `Destination`, `Source`, and `Store` gains
  a 5th/6th/4th positional slot for setup options; existing aliases compile
  unchanged because the slot defaults to `unknown`.
  `Config<T>.setup?: boolean | SetupOptions<T>` is added across all three kinds
  and validated by the corresponding Zod `ConfigSchema` plus the flow component
  schemas in `@walkeros/core/schemas/flow.ts`.

  CLI:
  - `walkeros setup <kind>.<name>` runs a single component's `setup()` function.
  - `<kind>` is `source`, `destination`, or `store` (transformers have no
    provisioning).
  - `--config <path>` (default `./flow.json`), `--flow <name>` for multi-flow
    configs, plus standard `--json` / `--verbose` / `--silent`.
  - Exit 0 on success or skip; non-zero on failure. Skip narration covers three
    cases: no `setup()` on the package, `config.setup === false`, or
    `config.setup` unset.
  - When the package's `setup()` returns a non-undefined value, the CLI emits it
    as JSON on stdout for `jq` piping.

- 1524275: Source lifecycle redesign: factory + eager `init` + collector-gated
  `on()`

  Source factories must now be side-effect-free. The collector calls
  `Instance.init()` on each source eagerly after all factories register.
  `require` no longer gates code execution. It gates `on(type)` delivery (events
  queue in `Instance.queueOn` until the source is started, then replay).
  `collector.pending.sources` has been removed; per-source state lives on
  `Source.Instance` (`queueOn`) and `Source.Config` (`init`, `require`).

  Migration: any source factory with side effects (queue draining, walker
  command emission, listener attachment) should move those into the returned
  Instance's optional `init` method. Tests asserting on
  `collector.pending.sources` should read `collector.sources[id]` and inspect
  `config.init` / `config.require` instead.

  Fixes the elbLayer queue replay clobbering fresh consent/user state,
  late-activated sources missing `walker run`, and inter-source require chains
  racing when a non-required source's init fired a state-mutating walker command
  before later require-gated sources had been registered.

- 03d7055: Merge `definitions` into `variables`. Single concept, single syntax
  `$var.name(.deep.path)?`. Whole-string references preserve native type; inline
  interpolation requires scalars. Deep paths and recursive resolution with cycle
  detection now supported. `Flow.Definitions`, `Flow.Primitive`, and the `$def.`
  reference syntax are removed.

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

- 942a7fe: Flow v4: type redesign and cross-flow references.

  Breaking changes:
  - Renamed `Flow.Settings` (single-flow shape) to `Flow`. The new
    `Flow.Settings` is the arbitrary kv-bag inside `Flow.Config` (matches
    `Destination.Settings` semantics).
  - Renamed `Flow.Config` (root file shape) to `Flow.Json`.
  - Removed `Flow.Web` and `Flow.Server`. Replaced by
    `config.platform: 'web' | 'server'` (a string discriminator).
  - Renamed `Flow.InlineCode` to `Flow.Code`.
  - Renamed `Flow.SourceReference` / `DestinationReference` /
    `TransformerReference` / `StoreReference` to `Flow.Source` / `Destination` /
    `Transformer` / `Store` (Reference suffix dropped).
  - Renamed `Flow.ContractEntry` to `Flow.ContractRule`.
  - Lifted `bundle` and platform fields into the per-flow `config` block.
  - `flow.json` `version` bumped from 3 to 4. v3 input is rejected (no compat
    shim).

  New:
  - `$flow.X.Y` reference resolves to `flows.X.config.Y` in the same file.
    Useful for linking a web flow's API destination to a server flow's deployed
    URL without duplicating values.
  - Per-flow `Flow.Config` block: `{ platform, url, settings, bundle }`.
  - `walkeros validate` warns on unresolved `$flow.X.Y` (use `--strict` to
    error). `walkeros bundle` and `walkeros deploy` always error on unresolved
    refs.
  - See `docs/migrating/v3-to-v4.mdx` on the website for the manual migration
    steps. No automated codemod is shipped.

- cfc7469: **Breaking — `@walkeros/core`:** `fetchPackage(name, { baseUrl })`
  now expects the host app to expose the v2 `/api/packages/[name]` endpoint that
  returns the merged `WalkerOSPackage` shape directly (single round-trip,
  `?expand=all`). The previous two-fetch pattern (`?path=package.json` +
  `?path=dist/walkerOS.json`) is removed. Hosts must serve the v2 shape; the
  offline jsdelivr fallback is unchanged.

  **Feature — CLI/MCP/explorer:** Outbound walkerOS-aware HTTP clients now
  identify themselves to the configured app origin via
  `X-Walkeros-Client: walkeros-{cli|mcp}/{version}`. `@walkeros/explorer`
  exports `setPackageTypesBaseUrl(url?)` so host apps can proxy `.d.ts` through
  their own origin (used by the walkerOS Tag Manager app to drop the jsdelivr
  CDN allowance entirely).

- 1ef33d9: **BREAKING:** Unified callback signatures across mapping and on.\*
  subscriptions.

  Every callback in walkerOS now reads `(data, context) => result`. Sources,
  transformers, destinations, and stores already conformed; mapping and on.\*
  join the family in v4.1.

  ### Mapping callbacks

  `fn`, `condition`, and `validate` now share a single shape:

  `(value, context: Mapping.Context) => result`

  `Mapping.Options` is removed. Replaced by `Mapping.Context`:

  ```ts
  interface Context {
    event: WalkerOS.DeepPartialEvent;
    mapping: Value | Rule;
    collector: Collector.Instance; // required
    logger: Logger.Instance; // required
    consent?: WalkerOS.Consent; // resolved consent
  }
  ```

  Rule-level `condition` is now `(event, context) => boolean`.
  `Mapping.Options.props` is removed (no production callers).

  #### Mapping upgrade

  ```ts
  // before
  const fn: Mapping.Fn = (value, mapping, options) => /* … */;
  const cond: Mapping.Condition = (value, mapping, collector) => /* … */;
  const val: Mapping.Validate = (value) => /* … */;

  // after
  const fn: Mapping.Fn = (value, context) => /* … */;
  const cond: Mapping.Condition = (value, context) => /* … */;
  const val: Mapping.Validate = (value, context) => /* … */;
  ```

  In `$code:` strings (flow.json):

  ```json
  // before
  "fn": "$code:(value, mapping, options) => …"
  "condition": "$code:(value, mapping, collector) => …"

  // after
  "fn": "$code:(value, context) => …"
  "condition": "$code:(value, context) => …"
  ```

  `context.mapping` replaces the second positional arg; `context.collector`,
  `context.logger`, and `context.consent` are all available.

  One-arg callbacks like `(value) => value.toUpperCase()` continue to work
  unchanged.

  ### On.\* subscription callbacks

  `walker.on('consent', …)`, `walker.on('ready', …)`, etc. now receive
  `(data, context: On.Context) => void | Promise<void>`. The legacy `Context`
  interface, `*Config` aliases, and `Options` discriminated union are removed.

  ```ts
  interface Context {
    collector: Collector.Instance; // required
    logger: Logger.Instance; // required
  }

  type Fn<TData = unknown> = (
    data: TData,
    context: Context,
  ) => void | Promise<void>;

  type ConsentFn = Fn<WalkerOS.Consent>;
  type SessionFn = Fn<Collector.SessionData | undefined>;
  type UserFn = Fn<WalkerOS.User>;
  type ReadyFn = Fn<void>;
  type RunFn = Fn<void>;
  type GenericFn = Fn<unknown>;
  ```

  The new `On.Subscription` alias is the registerable union for
  `walker.on(action, X)`.

  #### On.\* upgrade

  ```ts
  // before
  walker.on('consent', { marketing: (collector, consent) => /* … */ });
  walker.on('ready', (collector) => /* … */);
  walker.on('session', (collector, session) => /* … */);

  // after
  walker.on('consent', { marketing: (consent, ctx) => /* … */ });
  walker.on('ready', (_, ctx) => /* … */);
  walker.on('session', (session, ctx) => /* … */);
  ```

  `ctx.collector` replaces the positional first arg; `ctx.logger` is also
  available.

  ### Why both at once

  Both refactors follow the same `(data, context)` pattern. Shipping them in one
  release means consumers do one search-and-replace pass instead of two, and the
  codebase reaches full callback-signature consistency in v4.1.

### Minor Changes

- 8e06b1f: **BREAKING:** Unified reference syntax: `$store:id` and
  `$secret:NAME` now use the dot separator: `$store.id` and `$secret.NAME`.

  The coherent rule across every walkerOS reference is:
  - **`.`** key or path (resolver looks up or walks what follows)
  - **`:`** literal value or raw-code payload (resolver uses what follows
    verbatim)

  `$var.`, `$def.`, `$env.NAME[:default]`, `$contract.`, and `$code:(…)` are
  unchanged, they already fit the rule.

  Every shipped example, published `walkerOS.json` metadata, doc page, and skill
  has been updated. A new canonical reference-syntax guide lives at
  `/docs/guides/reference-syntax`. Regex constants (`REF_VAR`, `REF_DEF`,
  `REF_ENV`, `REF_CONTRACT`, `REF_STORE`, `REF_SECRET`, `REF_CODE_PREFIX`) are
  exported from `@walkeros/core` import these instead of hand-rolling regexes.

  ### Upgrade

  Search-and-replace across your flow configs:

  ```
  $store:<id>      → $store.<id>
  $secret:<NAME>   → $secret.<NAME>
  ```

  Everything else stays the same. Your `$var.*`, `$def.*`, `$env.*`,
  `$contract.*`, and `$code:*` references need no changes.

### Patch Changes

- 465775c: Add Monaco IntelliSense for `$flow.X` cross-flow references in
  `Code`/`CodeBox`. Completion offers known sibling flow names from the parsed
  flow document, hover describes the resolved target, decorations style matches
  the other reference prefixes, and unknown flow names emit a warning marker.
  Re-export `REF_FLOW` from `@walkeros/core` so consumers can build inline regex
  tooling without reaching into the subpath.
- 3d50dd6: JSON Schema exports now include canonical `id` + `title` (e.g.
  `Destination.Config`, `Logger.Config`) — replaces anonymous `__schema0` /
  `object` / `any` labels. Extracts shared `LoggerConfigSchema` (was inlined
  5×). Removes deprecated `schemas/value-config.ts`. No TypeScript surface
  changes.

## 3.4.2

## 3.4.1

### Patch Changes

- 12adf24: Step examples can now carry a `title`, `description`, and `public`
  flag. Non-public examples stay hidden from the docs and AI tools so first-time
  visitors see only the canonical ones.
- 75aa26b: `useHooks` now isolates hook failures. A pre-hook that throws no
  longer crashes the pipeline — the wrapped function is called directly and a
  warning is logged. A post-hook that throws leaves the original result in
  place. Added optional 4th `logger` parameter so warnings route through the
  walkerOS Logger (falls back to `console.warn` when no logger is provided). All
  collector call sites now pass `collector.logger`.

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

- 74940cc: Add `TransformerSchemas` and `StoreSchemas` namespaces with
  `ConfigSchema` / `configJsonSchema` exports. Mirrors the existing
  `DestinationSchemas` / `SourceSchemas` pattern so every component type has a
  documented Config schema available via `@walkeros/core/dev`.

  Reconcile pre-existing drift between TS Config interfaces and their Zod
  schemas:
  - `DestinationSchemas.ConfigSchema` now includes `before`, `next`, `cache`,
    `disabled`, `mock`, `include` (matching `Destination.Config`) and drops
    phantom `onError` / `onLog` fields that were never wired in the TS type or
    consumed at runtime.
  - `SourceSchemas.ConfigSchema` now includes `disabled` and drops a phantom
    `onError` field.
  - `MappingSchemas.ConfigSchema` now includes `include`, matching
    `Mapping.Config` (the base `Source.Config` extends).
  - `CollectorSchemas.ConfigSchema` now includes `logger` and drops phantom
    `verbose` / `onError` / `onLog` fields not present in `Collector.Config`.
  - `CollectorSchemas.InitConfigSchema` now includes `transformers`, `stores`,
    `hooks`, matching `Collector.InitConfig`.

  Add a compile-time drift guard at
  `packages/core/src/schemas/__tests__/config-drift.test-d.ts`. Any future
  divergence between a Config TS interface and its Zod schema fails
  `tsc --noEmit` (already wired into the project's `typecheck` script and CI).
  Keys-only check; value types may still differ for recursive or generic-slot
  fields where Zod cannot express TS-side precision.

## 3.3.1

## 3.3.0

### Minor Changes

- 2849acb: **BREAKING CHANGE:** The `packages` block has moved from
  `flow.<name>.packages` to `flow.<name>.bundle.packages`. Flow files using the
  old shape fail fast with a migration error pointing to the new location.

  Also adds `flow.<name>.bundle.overrides` — a `Record<string, string>` for
  pinning transitive dependency versions, matching npm's `overrides` semantics.
  Use this to resolve version conflicts when a transitive dependency's declared
  range conflicts with another required version in the same tree (the original
  motivating case: `@amplitude/engagement-browser` pins
  `@amplitude/analytics-types@^1.0.0` while `@amplitude/analytics-browser`
  transitively requires `analytics-types@2.11.1` exact — previously an
  unresolvable bundler conflict).

  **Migration:** move the existing `packages` block one level deeper into a new
  `bundle` wrapper.

  ```diff
    {
      "version": 3,
      "flows": {
        "default": {
          "web": {},
  -       "packages": {
  -         "@walkeros/collector": {}
  -       },
  +       "bundle": {
  +         "packages": {
  +           "@walkeros/collector": {}
  +         }
  +       },
          "sources": { },
          "destinations": { }
        }
      }
    }
  ```

  **Overrides example:**

  ```json
  {
    "flows": {
      "default": {
        "web": {},
        "bundle": {
          "packages": {
            "@walkeros/web-destination-amplitude": {}
          },
          "overrides": {
            "@amplitude/analytics-types": "2.11.1"
          }
        }
      }
    }
  }
  ```

  Overrides only substitute **transitive** dependencies during resolution —
  direct package specs declared in `bundle.packages` always win. Overrides
  targeting a direct local-path package emit a warning and are ignored. Peer
  constraint mismatches against the chosen override emit a warning but do not
  error (the override is an explicit user directive).

- 08c365a: Add `include` as a first-class field on `Destination.Config`
  (destination-level) and `Mapping.Rule` (per-event override). The collector
  resolves `include` in `processEventMapping` before calling `push()`,
  flattening specified event sections into prefixed key-value pairs (e.g.
  `data_price: 420`) and merging them as the bottom layer of `context.data`.

  Rule-level `include` replaces config-level (not additive). Merge priority:
  include (bottom) → config.data → rule.data (top, wins on conflict). The
  `context` section correctly extracts `[0]` from OrderedProperties tuples.

  New export: `flattenIncludeSections(event, sections)` from `@walkeros/core`.

- 08c365a: Add `skip?: boolean` to `Mapping.Rule` as a universal sibling of
  `ignore`. Destinations can now honor a rule-level `skip` to process
  `settings.*` side effects (identify, revenue, group, etc.) while omitting
  their default forwarding call (`track()`, `capture()`, `event()`). Replaces
  destination-specific `settings.skipTrack` / `settings.skipEvent` toggles.

  `processEventMapping()` now returns an explicit `skip: boolean` field
  alongside `ignore`. The collector does not short-circuit on `skip` — it still
  calls `destination.push()` so the destination can run its side effects. The
  destination implementation reads `context.rule?.skip` and gates its default
  forwarding call on `!skip`.

  `ignore: true` still wins when both flags are set on the same rule.

- 08c365a: Add `command` field to `Flow.StepExample` for routing non-event
  inputs through walker commands (`consent`, `user`, `run`, `config`). Replaces
  the gtag-only `_consent: true` magic marker pattern. Test runners can now
  explicitly opt into `elb('walker <command>', in)` instead of pushing `in` as a
  regular event.

  **Breaking for anyone copying gtag's step-example test runner:** the
  `_consent: true` magic marker on `mapping` is gone. Migrate to
  `command: 'consent'` on `Flow.StepExample`.

### Patch Changes

- 08c365a: Expand `getMarketingParameters` to recognise 25+ ad platform click
  IDs (Pinterest, Reddit, Quora, Yandex, Outbrain, Taboola, Mailchimp, Klaviyo,
  HubSpot, Adobe, Impact, CJ, Branch, plus Google's `wbraid`/`gbraid`). Add a
  new `platform` field that resolves the click ID to a canonical platform
  identifier (e.g. `gclid` → `google`, `fbclid` → `meta`). Multi-click-ID URLs
  are resolved deterministically via a priority order.

  Custom click-ID registries can be passed as the third argument to
  `getMarketingParameters`, or via the new `clickIds` field in the session
  source settings — so flow.json users can extend or override defaults without
  touching code.

## 3.2.0

### Minor Changes

- eb865e1: Add chainPath to ingest metadata and support path-specific mocks via
  --mock destination.ga4.before.redact='...'
- c0a53f9: Flow graph architecture: symmetric before/next hooks, mutable Ingest,
  per-destination isolation.
  - Add symmetric `before`/`next` to all step types (sources, transformers,
    destinations)
  - Add `Ingest` interface with mutable `_meta` tracking (hops, path)
  - Parameterize `Transformer.Fn<T, E>` and `Result<E>` on event type
  - Support `Result[]` return from transformers for fan-out
  - Remove `Object.freeze(ingest)` — ingest is fully mutable
  - Upgrade `setIngest` to create typed `Ingest` with `_meta`
  - Clone ingest per destination to prevent cross-contamination
  - Add `createMockContext` test utility for context construction

- f007c9f: Wire initConfig.hooks into collector instance. Simulation uses
  prePush/postDestinationPush hooks for event capture. Hooks are wired by
  startFlow before events fire.
- bf2dc5b: Add conditional routing and native cache as built-in config
  properties on sources, transformers, and destinations.

  **Routing:** NextRule[] in next/before properties enables conditional step
  chaining, replacing @walkeros/transformer-router.

  **Cache:**
  - Cache rules use the same match syntax as routing (MatchExpression)
  - Source cache: full pipeline caching with respond interception
  - Transformer cache: step-level memoization, chain continues
  - Destination cache: event deduplication
  - Update rules modify cached results on read via getMappingValue
  - Default per-collector memory store with namespaced keys

  compileMatcher upgraded to use getByPath for scoped dot-paths (ingest.method,
  event.name). Removed @walkeros/server-transformer-cache (replaced by native
  cache).

- da0b640: Add include/exclude destination filter to collector.push PushOptions.
  Sources can now control which destinations receive their events. Destination
  simulation uses the full collector pipeline with include filter, giving
  production-identical event enrichment, consent, and mapping.

## 3.1.1

## 3.1.0

### Minor Changes

- 966342b: Add mergeConfigSchema to core and integrate into MCP package_get
  tool.

  package_get now returns schemas.config — a merged JSON Schema combining base
  config fields (require, consent, logger, mapping, etc.) from core with the
  package's typed settings schema. Runtime-only fields (env, onError, onLog) are
  excluded.

- df990d4: Unified source simulation input. All source simulation uses
  SourceInput { content, trigger?, env? } — one format for CLI, MCP, and tests.
  Removes legacy runSourceLegacy and deprecated SimulateSource fields. CLI gains
  --step flag. MCP flow_simulate drops example parameter (use flow_examples to
  discover, then provide event). flow_examples now returns trigger metadata.
  StepExample Zod schema aligned with TypeScript type.

### Patch Changes

- dfc6738: MCP api tool: replace overloaded `id` param with explicit `projectId`
  and `flowId`. CLI functions now throw structured ApiError with code and
  details from the API response. mcpError forwards structured error data to MCP
  clients.
- bee8ba7: Replace hardcoded package registry with live npm search. Package
  catalog is now fetched dynamically from npm and enriched with walkerOS.json
  metadata from CDN.

  Change platform type from string to array. Packages declare platform as
  ["web"], ["server"], or ["web", "server"]. Empty array means
  platform-agnostic. The normalizePlatform utility handles backwards
  compatibility with the old string format from already-published packages.

  Remove outputSchema from package_get to prevent SDK validation crashes on
  unexpected field values.

- 966342b: Add missing fields to Zod schemas: require, logger, ingest on
  Source.Config and require, logger on Destination.Config. These fields existed
  in TypeScript types but were absent from schemas, making them undiscoverable
  via JSON Schema and MCP.

## 3.0.2

## 3.0.1

## 3.0.0

### Major Changes

- 0e5eede: BREAKING: Flow configs now require `"version": 3`. Versions 1 and 2
  are no longer accepted. To migrate, change `"version": 1` or `"version": 2` to
  `"version": 3` in your walkeros.config.json.
- d11f574: Rename Flow.Setup to Flow.Config and Flow.Config to Flow.Settings for
  consistent Config/Settings naming convention at every level. Breaking change:
  all type names, function names, schema names, and API URL paths (/configs →
  /settings) updated.
- 23f218a: Replace flat/v2 contract format with named contracts supporting
  extends inheritance.

  BREAKING CHANGES:
  - `contract` is now a map of named contract entries (e.g.,
    `{ "default": { ... }, "web": { ... } }`)
  - `version` field inside contracts removed
  - `$tagging` renamed to `tagging`
  - Legacy flat contract format removed
  - `$globals`, `$context`, `$custom`, `$user`, `$consent` references removed
  - Settings-level `contract` field removed (use named contracts at config
    level)
  - Auto-injection of `$tagging` into `collector.tagging` removed (use
    `$contract.name.tagging` explicitly)
  - Validator `contract` setting renamed to `events` (receives raw schemas, not
    `{ schema: ... }` wrappers)

  NEW FEATURES:
  - Named contracts with `extends` for inheritance (additive merge)
  - Generalized dot-path resolution: `$def.name.nested.path`,
    `$contract.name.section`
  - `$contract` as first-class reference type with path access
  - `$def` inside contracts supported via two-pass resolution
  - `$def` aliasing for reducing repetition: `{ "c": "$contract.web" }` then
    `$def.c.events`

### Minor Changes

- 6ae0ee3: Add v2 structured contract format with globals, context, custom,
  user, and consent sections.

  Contracts can now describe cross-event properties (globals, consent, etc.)
  alongside entity-action event schemas. Top-level sections are JSON Schemas
  that merge additively into per-event validation.

  Breaking: None. Legacy flat contracts continue working unchanged. v2 is opt-in
  via `version: 2` field.

- 1fe337a: Add hints field to walkerOS.json for lightweight AI-consumable
  package context.

  Packages can now export a `hints` record from `src/dev.ts` containing short
  actionable tips with optional code snippets. Hints are serialized into
  `walkerOS.json` by buildDev() and surfaced via the MCP `package_get` tool.

  Pilot: BigQuery destination includes hints for authentication, table setup,
  and querying.

- c83d909: Add Store types as fourth modular component type. Stores provide
  pluggable key-value storage (get/set/delete/destroy) with sync and async
  support for browser and server backends.
- b6c8fa8: Add stores as a first-class component type in Flow.Config. Stores get
  their own `stores` section in flow settings, a `collector.stores` registry,
  and `$store:storeId` env wiring in the bundler. Includes `storeMemoryInit` for
  Flow.Config compatibility and type widening in cache/file transformers.

### Patch Changes

- 2b259b6: Fix deterministic package version resolution in bundler.
  - Two-phase resolve-then-install prevents version overwrites
  - peerDependencies resolved at lowest priority (not equal to deps)
  - Per-build temp directories prevent cross-build interference
  - Optional peerDeps (peerDependenciesMeta) correctly skipped
  - Prerelease versions handled with includePrerelease flag
  - Package names validated against npm naming rules

- 2614014: Fix: `consent: {}` on destination config now auto-grants instead of
  blocking all events forever
- 37299a9: Extract match logic (compileMatcher, MatchExpression, MatchCondition,
  MatchOperator, CompiledMatcher) from router to core as shared utility. Router
  now imports from core — no public API changes.
- 499e27a: Fix getByPath breaking on falsy intermediate values (0, false, "")
- d11f574: Fix $var/$def/$env resolution in transformer configs and env fields

  Previously, `resolvePatterns` was not called on transformer configs or any
  component's `env` field. This meant `$var.name`, `$def.name`, and `$env.NAME`
  references in those positions were passed through as literal strings. Now all
  component types (sources, destinations, transformers, stores) have both
  `config` and `env` resolved consistently.

- 5cb84c1: Replace hand-written MCP resources with auto-generated JSON Schemas
  from @walkeros/core. Add walkerOS.json to 5 transformer packages. Variables
  resource remains hand-maintained (runtime interpolation patterns).
- 499e27a: Add sideEffects declarations to all packages for bundler tree-shaking
  support.

## 2.1.1

### Patch Changes

- fab477d: Replace union transformer return type with unified
  `Transformer.Result` object. Transformers now return `{ event }` instead of
  naked events, and can optionally include `respond` (for wrapping) or `next`
  (for branching). The `BranchResult` type and `__branch` discriminant are
  removed.

## 2.1.0

### Minor Changes

- 7fc4cee: Add default values and improved descriptions to flow schemas for
  better IDE IntelliSense
- cb2da05: Add data contracts for centralized event validation and documentation
- 2bbe8c8: Add destroy lifecycle method to all step types (sources,
  destinations, transformers) and shutdown command to collector
- 3eb6416: Add unified `env.respond` capability. Any step (transformer,
  destination) can now customize HTTP responses via
  `env.respond({ body, status?, headers? })`. Sources configure the response
  handler — Express source uses createRespond for idempotent first-call-wins
  semantics. CLI serve mode removed (superseded by response-capable flows).
- 02a7958: Add WARN log level (ERROR=0, WARN=1, INFO=2, DEBUG=3). Logger
  instances expose `warn()` method routed to `console.warn` and `json()` method
  for structured output. Config accepts optional `jsonHandler`. MockLogger
  includes both as jest mocks. CLI logger unified with core logger via
  `createCLILogger()` factory.
- 026c412: Unified simulation API: single simulate() function replaces
  simulateSource/simulateDestination/simulateTransformer/simulateFlow. Built-in
  call tracking for destinations via wrapEnv. No bundling required for
  simulation.
- 7d38d9d: Add `validateFlowSetup` for portable Flow.Setup validation with
  line/column positions and IntelliSense context extraction.

### Patch Changes

- 7fc4cee: Add contract as optional property to Flow.Setup schema
- 97df0b2: Step examples: upgrade all packages to blueprint pattern with inline
  mapping, no intermediate variables, no `all` export
- 97df0b2: Step examples: add mapping field to StepExample type, rewrite Meta
  Pixel examples with functional tests

## 2.0.1

### Patch Changes

- e34c11e: Align all packages to unified v2 with consistent dependency structure

## 1.4.0

### Minor Changes

- 7b2d750: Add walkerOS.json package convention for CDN-based schema discovery

## 1.3.0

### Minor Changes

- a4cc1ea: Add collector.status for per-source and per-destination delivery
  tracking

## 1.2.2

### Patch Changes

- 7ad6cfb: Fix transformer chains computed on-demand instead of pre-computed

  Transformer chains configured via `destination.before` now work correctly.
  Previously, chains were pre-computed at initialization but the resolution
  function was never called, causing `before` configuration to be silently
  ignored.

  **What changed:**
  - Chains now compute at push time from `destination.config.before`
  - Removed unused `collector.transformerChain` state
  - Removed dead `resolveTransformerGraph()` function
  - Dynamic destinations now support `before` property

## 1.2.1

### Patch Changes

- 6256c12: Add inline code support for sources, transformers, and destinations
  - Add `InlineCodeSchema` with `push`, `type`, and `init` fields for embedding
    JavaScript in flow configs
  - Make `package` field optional in reference schemas (either `package` or
    `code` required at runtime)
  - Update `flow-complete.json` example with inline code demonstrations
    including enricher transformer, debug destination, and conditional mappings

## 1.2.0

### Minor Changes

- f39d9fb: Add array support for transformer chain configuration

  Enables explicit control over transformer chain order by accepting arrays for
  `next` and `before` properties, bypassing automatic chain resolution.

  **Array chain behavior:**

  | Syntax                           | Behavior                                               |
  | -------------------------------- | ------------------------------------------------------ |
  | `"next": "validate"`             | Walks chain via each transformer's `next` property     |
  | `"next": ["validate", "enrich"]` | Uses exact order specified, ignores transformer `next` |

  **Example:**

  ```json
  {
    "sources": {
      "http": {
        "package": "@walkeros/server-source-express",
        "next": ["validate", "enrich", "redact"]
      }
    },
    "destinations": {
      "analytics": {
        "package": "@walkeros/server-destination-gcp",
        "before": ["format", "anonymize"]
      }
    }
  }
  ```

  When walking a chain encounters an array `next`, it appends all items and
  stops (does not recursively resolve those transformers' `next` properties).

- 888bbdf: Add inline code syntax for sources, transformers, and destinations

  Enables defining custom logic directly in flow.json using `code` objects
  instead of requiring external packages. This is ideal for simple one-liner
  transformations.

  **Example:**

  ```json
  {
    "transformers": {
      "enrich": {
        "code": {
          "push": "$code:(event) => ({ ...event, data: { ...event.data, enriched: true } })"
        },
        "config": {}
      }
    }
  }
  ```

  **Code object properties:**
  - `push` - The push function with `$code:` prefix (required)
  - `type` - Optional instance type identifier
  - `init` - Optional init function with `$code:` prefix

  **Rules:**
  - Use `package` OR `code`, never both (CLI validates this)
  - `config` stays separate from `code`
  - `$code:` prefix outputs raw JavaScript at bundle time

## 1.1.0

### Minor Changes

- 20eca6e: Breaking change: Unified dynamic pattern syntax in Flow
  configuration, sorry!

  **New syntax:**
  - `$def.name` - Reference definitions (replaces
    `{ "$ref": "#/definitions/name" }`)
  - `$var.name` - Reference variables (replaces `$variables.name`)
  - `$env.NAME` or `$env.NAME:default` - Reference environment variables

  **Migration:**

  | Old Syntax                              | New Syntax                             |
  | --------------------------------------- | -------------------------------------- |
  | `{ "$ref": "#/definitions/itemsLoop" }` | `$def.itemsLoop`                       |
  | `$variables.currency`                   | `$var.currency`                        |
  | `${GA4_ID}` or `${GA4_ID:default}`      | `$env.GA4_ID` or `$env.GA4_ID:default` |

  **Note:** Only `$env` supports defaults (`:default`) because environment
  variables are external and unpredictable. Variables (`$var`) are explicitly
  defined in config, so missing ones indicate a configuration error and will
  throw.

  **Example:**

  ```json
  {
    "variables": { "currency": "EUR" },
    "definitions": {
      "itemsLoop": { "loop": ["nested", { "map": { "item_id": "data.id" } }] }
    },
    "destinations": {
      "ga4": {
        "config": {
          "measurementId": "$env.GA4_ID:G-DEMO123",
          "currency": "$var.currency",
          "items": "$def.itemsLoop"
        }
      }
    }
  }
  ```

### Patch Changes

- b65b773: Queue on() events until destination init completes

  Destinations now receive `on('consent')` and other lifecycle events only after
  `init()` has completed. Previously, `on()` was called before `init()`,
  requiring workarounds like gtag's `initializeGtag()` call inside its `on()`
  handler.

  Also renamed queue properties for clarity:
  - `destination.queue` → `destination.queuePush`
  - `destination.onQueue` → `destination.queueOn`

## 1.0.0

### Major Changes

- 67c9e1d: Hello World! walkerOS v1.0.0

  Open-source event data collection. Collect event data for digital analytics in
  a unified and privacy-centric way.
