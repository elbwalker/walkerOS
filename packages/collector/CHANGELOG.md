# @walkeros/collector

## 4.11.0

### Patch Changes

- edf54f1: HTTP destinations now honour `config.timeout` for their request: a
  slow vendor answer is waited for as long as the destination's timeout (10
  seconds by default), where server destinations used to cut it at a fixed 5
  seconds. `sendServer` defaults to the same 10 seconds, and the conformance kit
  now fails a destination whose request stays open past its `config.timeout`.
- a6950ee: Core publishes a strict schema for a package's `vendor.json`, the
  vendor facts a step relies on with their sources, and the conformance kit
  checks a package's `vendor.json` against it.
- Updated dependencies [a6950ee]
  - @walkeros/core@4.11.0

## 4.10.1

### Patch Changes

- Updated dependencies [6c1fe92]
- Updated dependencies [b379c81]
- Updated dependencies [b379c81]
  - @walkeros/core@4.10.1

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

### Patch Changes

- 527c632: The shutdown waits for pushes in flight, and a push that arrives
  after it began answers `ok: false` with the retryable reason `shutting-down`.
  Pushes still running at the deadline make the command answer `ok: false` with
  the reason `timeout`. Core gains the runner's release contracts. walker.js
  grows by 531 gzip bytes (41,545 to 42,076, gzip level 9) for this standard
  shutdown behaviour.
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

### Minor Changes

- 5313635: The `minimal` check of `conformance` accepts a setting the schema
  leaves optional when the step needs it under the minimal example's config,
  such as a site ID that only `loadScript: true` requires. It starts the step
  without that setting and keeps it only when `init` refuses with a `config`
  error.
- fa46337: A mapping rule's `consent` is enforced on top of the destination's:
  matched events wait (web) or are skipped (server) until both are granted; a
  source drops them. Destinations select the rule as the event enters, so
  `before` chains, `state` and `policy` no longer change it; a `before` rename
  onto another rule logs ERROR `rule-not-applied`. walker.js grows about 1.3 KB.

### Patch Changes

- 5313635: `conformance` from `@walkeros/collector/dev` now checks the minimal
  example of every destination. Pass `minimal` (the package's
  `examples.minimal`, published from `src/examples/minimal.ts`), or
  `withoutMinimal` with the reason the package publishes none. A destination's
  conformance test that does neither fails until it adds one of the two.
- 34fd225: `runExamples` and `conformance` from `@walkeros/collector/dev` always
  run every example the way `walkerOS.json` publishes it: each function in the
  example runs from its source text, without the module it was written in. A
  function that needs an import fails the package test and names the example.
  The `published` option is gone.
- 1306d8a: An event JSON cannot serialize, such as one with a circular
  reference, is refused as invalid input. Invalid events are now logged as
  errors, once per source and minute, and Observe shows the push result's
  failure code. The conformance kit expects network failures thrown as a
  `StepError`, as `sendServer` and `sendWeb` do; a raw `fetch` error fails it.
  The web bundle `walker.js` grows by 157 bytes to 39,643 bytes, measured as
  gzip -9.
- 1fb57b0: The source cache no longer keeps a 5xx answer. A short store failure
  behind a cached route is no longer served for the whole cache time. A 404 or
  200 answer is still cached for the ttl.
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

- 2374f54: `@walkeros/collector/dev` adds `runExamples`, which runs step
  examples on a real collector, and `conformance`, a test kit with profiles
  (`http`, `sdk-env`, `web-sdk`, `vendor-global`, `socket`, `transformer`,
  `source`) that checks the failure contract of a destination, source,
  transformer or store and reports every broken item at once.
- 2374f54: Failures are explicit. A failing `init`, an open circuit breaker, a
  destination held past one retry window, a full pre-run queue and a throwing
  transformer answer `failed` or `ok: false` with a `reason`; consent waits stay
  `queued`. The collector writes one ERROR line per cause and minute, with a
  `suppressed` count, and never the event payload.
- 7e5fc27: A held event keeps the consent it was admitted with: when its
  destination's hold ends it is delivered even if the collector's consent
  changed in the meantime. A mapping value problem now logs once per mapping
  rule instead of once for all rules, so a second rule's problem is no longer
  hidden behind the first.
- 2374f54: An event that a rule with `ignore: true` drops is reported as
  skipped, not delivered: it is no longer under `done`, does not move `count`,
  and counts in `skipped`. A source answers `{ ok: true, dropped: true }`. New
  `walker flush` sends every pending destination batch at once and leaves the
  collector running.
- 2374f54: A destination or transformer `init` that does not settle within the
  step's timeout (destination `config.timeout`, default 10 seconds; transformers
  use the default) now fails the waiting pushes with code `timeout` instead of
  leaving them unanswered. The next push retries the `init`.
- 2374f54: A destination whose config sets `batch` without a `pushBatch`, or a
  mapping key with no effect at its position, logs one ERROR when it registers
  and still runs. A connection error that lost no event logs at WARN instead of
  ERROR.
- 2374f54: New `consentDenied: 'skip'` makes a server collector skip an event
  that a destination's consent does not allow, instead of queueing it for a
  grant that never comes. It counts in `skipped` and logs at DEBUG, never as an
  error. A destination without `init` is initialized without one, so its `on`
  handlers run.
- 7e5fc27: Transformers accept `config.timeout` in milliseconds (default 10000).
  It bounds `init` and each `push`; a push that does not settle fails the event
  with code `timeout` instead of leaving the push unanswered.
- 2374f54: The web bundle `walker.js` carries the full failure contract, the
  circuit breaker included. It grows from 35,181 bytes to 39,411 bytes, measured
  as gzip -9.
- 964590a: A web Observe config takes `slot: pageObserveSlot()` from
  `@walkeros/web-core`; without it one error line says so and Observe stays off.
  The conformance kit's browser profiles take `page` from
  `@walkeros/web-core/dev`. Observed web bundles need this CLI version.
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

- 7df8a2e: `elb` takes an event object,
  `elb({ name, data, trigger, context, nested, custom })`, a command,
  `elb('walker <command>', data)`, or the string form
  `elb('entity action', data)`. The positional `context`, `nested` and `custom`
  arguments are gone, and a second argument after an event object is no longer
  merged into `data`. Such arguments are ignored and reported as an error. The
  string form takes `data` only when it is a plain object; before, any non-array
  object, such as an element or a date, was taken.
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

- 98398fe: An event a source drops because its `config.consent` is not granted
  is no longer silent: the push result says `dropped: true`, a debug log names
  the source, and observers see a `skip` with the reason `consent`.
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
- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
- Updated dependencies [ff23953]
- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
  - @walkeros/core@4.7.2

## 4.7.1

### Patch Changes

- 0635330: Browser bundles built with the CLI only include observe, stores, step
  `state` and runtime validation when the flow uses them. A step `state` that
  such a bundle cannot run, for example on a destination added with
  `walker destination`, logs a warning.
- Updated dependencies [0635330]
- Updated dependencies [91e9aeb]
  - @walkeros/core@4.7.1

## 4.7.0

### Minor Changes

- 74821ed: Inside an array, a transformer's own `next` runs right after it, then
  the array continues. `many` works in every chain field, each match becoming a
  copy with a derived `event.id`. Unknown transformer ids warn and the chain
  continues, and a throwing transformer counts in `status.failed`. `walkChain`
  and `extractTransformerNextMap` are no longer exported.
- b9668bf: A destination's `on()` handler now receives the current state before
  any event is sent to it, including with `require`, `walker destination` at
  runtime, and state passed to `walker run`. Handlers are awaited up to
  `config.timeout`; a destination whose handler does not respond receives no
  events until it does. The exported `callDestinationOn` now returns a promise.
- 74821ed: New `collector.next`: a transformer chain run once per event before
  the destinations; a `stop` there drops it for all of them. Routes in every
  chain field can drop an event with `{ stop: true }`, optionally gated by
  `match`. A route `match` reads `{ ingest, event }` when the event reaches it.
  New `getRouteGraph`; `getNextSteps(spec, root)` requires its root.
- 74821ed: `state` paths resolve against `{ event, ingest }` and need an
  `event.` or `ingest.` prefix; a `get` can write into `ingest`, and an
  unresolvable key warns. Every step field now survives bundling: transformers
  with only `state` or `mapping`, and code steps with `cache` or `state`, were
  silently dropped before. `buildCacheContext` is renamed `createMappingRoot`.

### Patch Changes

- 786a860: AWS destinations now deliver in bundled flows without extra setup.
  Firehose batches by default, ends records with a newline (`newline: false`
  turns it off), sends mapped `data` and accepts `config.credentials`. Rejected
  records now count as failed. SNS works with `topicArn` alone and no longer
  creates topics at start. `walkeros setup` resolves `$secret` values; partial
  batch failures log their causes.
- 7e5e3de: A destination added at runtime now keeps the defaults its code ships,
  such as a default `batch`, just like a destination configured at startup.
  Values you pass in the destination config still win over those defaults, and a
  `require` set in the code's defaults now gates the destination as well.
- 74821ed: Simulate records every vendor call through one recorder, `observeEnv`
  from `@walkeros/core`, and runs offline: BigQuery, Data Manager and the
  Sheets, GCS and S3 stores reach the network through `env`. Client and `Env`
  types of BigQuery, Firehose, PostHog, SQS and Pub/Sub are structural.
  `@walkeros/cli` exports `resolveExportName` and `selectDevExamples` and drops
  `findExample` and `compareOutput`.
- e860006: `state` gains `mapping` to shape what a lookup returns or a write
  stores, merged into the target. An undeclared `state.store`, or a `file: true`
  store, is now a validation error in `walkeros validate` and deploy preflight;
  at runtime the entry logs an error or is skipped with a warning. The s3 and
  gcs stores report their `file` mode.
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

- 8802281: The BigQuery destination no longer applies `config.timeout` as a
  deadline on the Storage Write API append stream, which killed healthy
  connections roughly every ten seconds and caused reconnect churn, latency
  spikes, and intermittent 5xx responses. Error logs now show the error's
  message, name and status code in CLI output, and no longer include event
  payloads.
  - @walkeros/core@4.6.0

## 4.5.0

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
- Updated dependencies [63845bb]
- Updated dependencies [79cdcb0]
- Updated dependencies [756b571]
  - @walkeros/core@4.5.0

## 4.4.0

### Minor Changes

- 393b942: Every event now gets its span id at entry, so all of its records
  carry the same id and its journey is whole from the first hop. Batched
  deliveries report per entry: each event in a batch gets its own flush or error
  frame, so an event in a failed batch is never reported as delivered. Those
  frames emit when the batch settles rather than when the flush starts.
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

- 35756dd: Globals tagged with `data-elbglobals` are page level again:
  `walker init` on an element no longer hides globals defined outside it.
  Collector globals are merged into the event during enrichment, so destinations
  and post-collector transformers see the same finished values. An event keeps
  the globals it was captured with, so a later `walker globals` never reaches an
  event awaiting consent.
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
- Updated dependencies [f2030ab]
- Updated dependencies [2d6ab82]
  - @walkeros/core@4.3.1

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
- 9506e3e: Events now carry per-flow config provenance on
  `event.source.release`, a flow-name to release map that accumulates as an
  event crosses flows (web capture to server processing), so a delivered event
  shows which config handled it. The collector no longer stamps `source.version`
  (external source emitters may still set it). In this first version, aws and
  gcp crossings are not yet covered.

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

- bd9188d: Enforce consent gating on destination initialization. A destination
  that declares a consent requirement is never initialized while that consent is
  denied, including the path that flushes queued `on` (consent) signals.
  Initialization is now fail-closed: it requires an affirmative consent decision
  from the caller, so a destination cannot load or send under denied consent.
- d8aebd1: Trace-level telemetry now carries the inbound event on every pipeline
  hop, so per-step observers can show what each collector, transformer, and
  destination actually received. The destination's outbound frame now reports
  the delivered event as its payload, and the raw delivery response moves to
  `meta.response`.
- d1b41ca: The collector now stamps a run-scoped trace id (`event.source.trace`)
  and a per-run sequence number (`event.source.count`) onto every event, minted
  fresh on each `run`. These group all events of a page load or run and are
  preserved unchanged when events are forwarded from web to server, giving a
  stable correlation id across the pipeline. Adds `getTraceId`, and `getSpanId`
  now uses the cryptographic random source.
- 8afb7cc: Add a per-destination circuit breaker that skips a destination after
  consecutive transport failures and probes once after a cooldown, so a
  persistently failing destination stops retrying on every event. Out-of-band
  `reportError` calls are routed to the dead-letter queue (when an event is in
  hand) or counted as connection errors and surfaced in status.
- Updated dependencies [5cbcd23]
- Updated dependencies [31c6858]
- Updated dependencies [d1b41ca]
- Updated dependencies [0a8a08b]
- Updated dependencies [8afb7cc]
  - @walkeros/core@4.2.1

## 4.2.0

### Minor Changes

- 654ba38: Consent and state-gated source reactions, such as the session
  source's session start, now fire reliably regardless of source init order or
  whether state arrives before or after `run`. The collector delivers each state
  change exactly once per subscriber, so sources no longer need to re-fire on
  repeat collector notifications of the same state.
- c27d3c1: Destinations now batch every event when you set `config.batch`, with
  no `'* *'` wildcard mapping rule needed. A bare number sets the debounce wait;
  `{ wait, size, age }` tunes the window. Rule-level `batch` still overrides per
  event type, and pending batches now flush on shutdown.

  Migration: if you previously set `config.batch` alongside a single
  non-wildcard rule `batch`, `config.batch` only capped that rule before; it now
  batches all of the destination's events. To batch only specific events, drop
  `config.batch` and set `batch` on those rules.

- 126c0f1: A source or destination with a `require` gate now activates reliably
  from the collector's current recorded state, regardless of source init order
  or which source provided the required state (such as a CMP applying consent).
  CMP and session sources now perform their initial consent read during
  `init()`, so construction stays side-effect free.

### Patch Changes

- 76d32c1: Batched destination delivery now reports failures. A batch push that
  fails (including BigQuery row errors) is routed to the dead-letter buffer and
  counted as failed instead of being silently dropped, and graceful shutdown
  waits for in-flight batches to finish. Also fixes a shutdown timer that could
  delay process exit, and makes a zero millisecond batch wait (`batch: 0`)
  correctly enable batching.
- 5b1a134: Lifecycle dispatch now fails closed when called with a non-collector
  argument. If an internal function is ever reached by foreign code (for example
  a global name collision), it returns quietly instead of throwing, so it can no
  longer break the surrounding page.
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

- 6a72a32: Source simulation gains a `collector` step that runs the real
  collector enrichment and returns the fully enriched event. Transformer
  simulation now accepts an optional raw `ingest` so request decoders like GA4
  can be tested standalone by supplying a `url`. The `flow_simulate` MCP tool
  accepts the new collector step and the transformer `ingest` input.
- 3eb2467: Add a declarative `state` block for `get`/`set` against a store,
  replacing `$code:` for simple fetch and stash. Available on source,
  transformer, and destination steps; defaults to an in-memory store.
- 5b1a134: Stores now use one structured value type with binary (`Uint8Array`)
  as a first-class leaf, serialized by a shared codec. A new `file: true` store
  option serves byte-exact assets such as walker.js (default is structured
  key-value). TTL is owned by the cache layer, not the store. Sheets is
  structured-only and rejects `file: true`.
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

- 0b7f494: The collector exposes `observers: Set<ObserverFn>` so any subscriber
  can watch every step of the pipeline. Each source, transformer, destination,
  and store call emits a `FlowState` record with timings, mapping match, consent
  state, and skip reasons. `createTelemetryObserver` from `@walkeros/core`
  batches emissions to an HTTP endpoint, and the CLI runtime picks up the
  `traceUntil` flag from its heartbeat so trace mode toggles take effect without
  a redeploy.
- Updated dependencies [b0279ee]
- Updated dependencies [b0279ee]
- Updated dependencies [0b7f494]
  - @walkeros/core@4.1.1

## 4.1.0

### Minor Changes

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

- fd6076e: Walker commands `destination`, `hook`, and `on` now take a single
  Init object: `elb('walker destination', { code, config })`,
  `elb('walker hook', { name, fn })`, `elb('walker on', { type, rules })`. The
  previous positional forms and the `{ push }` shorthand are removed; the
  `options` argument is gone from `collector.command`, `addDestination`, and
  `commonHandleCommand`.

### Patch Changes

- e155ff8: Cache reads through `checkCache` are now correct against async stores
  (filesystem, Redis, any store with an async `get`). Previously a custom async
  store could silently miss the cache.

  `checkCache` returns a Promise. External callers must add `await`.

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

- e800974: `Status.dropped` is now keyed by stepId, so operators can see at a
  glance which step dropped events. Read with
  `status.dropped["collector"]?.queue` or
  `status.dropped["destination.<id>"]?.queue` / `.dlq`, or build the key with
  the new `stepId()` helper exported from `@walkeros/core`. Breaking change: the
  previous flat shape (`status.dropped.queue` / `.queuePush` / `.dlq`) and the
  per-destination `dropped` field on `DestinationStatus` are removed.
- 6cdc362: Add `@walkeros/transformer-ga4`: GA4 Measurement Protocol v2 decoder
  transformer with default mappings for 33 standard events. Server-side use via
  `source-express` in the `before` chain.

  Also: fix collector to preserve fan-out in `source.before` chains. Previously,
  when a before-transformer returned an array of events, only the first
  survived. This enables vendor-protocol decoders (GA4, Segment, Snowplow, etc.)
  to fan a batched request into N walkerOS events.

- e800974: Internal pipeline failures in mapping, source startup, transformer
  init, and destination init now log via the scoped logger and increment
  `collector.status.failed`. Previously silent. User-supplied callbacks (mapping
  `condition`/`fn`/`validate`, `on` subscriptions) log on throw but do not
  affect `status.failed`. A source whose `init()` throws now stays
  `config.init === false` instead of being marked initialized.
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

## 4.0.2

### Patch Changes

- Updated dependencies [a6a0ea7]
  - @walkeros/core@4.0.2

## 4.0.1

### Patch Changes

- cb265eb: Surface destination init errors in logs at ERROR level. Previously,
  two layers swallowed errors silently: the gcp destination's init catch only
  logged for `isNotFound` errors and re-threw everything else without logging;
  the collector wrapped `destinationInit` with `tryCatchAsync` (no `onError`),
  which silently returned `undefined` on a thrown error and treated the
  destination as not-initialized. Combined effect: a real init failure (e.g.,
  the recent `streamType` regression in BigQuery Storage Write API call) showed
  only `[gcp-bigquery] init` in DEBUG logs and nothing else, regardless of log
  level.

  Now: gcp's init catch logs every error at ERROR before re-throwing (with
  consistent `error:` context key), AND the collector logs at ERROR via
  `logger.scope(destType).error('Destination init threw', { error })` if init
  throws or rejects. Failures are never silent. Mocks updated to enforce the new
  shapes; tests cover both sync-throw and async-rejection variants.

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

- Updated dependencies [381dfe7]
- Updated dependencies [1524275]
- Updated dependencies [03d7055]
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

- Updated dependencies [93ea9c4]
- Updated dependencies [465775c]
- Updated dependencies [942a7fe]
- Updated dependencies [cfc7469]
- Updated dependencies [8e06b1f]
- Updated dependencies [3d50dd6]
- Updated dependencies [1ef33d9]
  - @walkeros/core@4.0.0

## 3.4.2

### Patch Changes

- @walkeros/core@3.4.2

## 3.4.1

### Patch Changes

- 75aa26b: `useHooks` now isolates hook failures. A pre-hook that throws no
  longer crashes the pipeline — the wrapped function is called directly and a
  warning is logged. A post-hook that throws leaves the original result in
  place. Added optional 4th `logger` parameter so warnings route through the
  walkerOS Logger (falls back to `console.warn` when no logger is provided). All
  collector call sites now pass `collector.logger`.
- Updated dependencies [12adf24]
- Updated dependencies [75aa26b]
  - @walkeros/core@3.4.1

## 3.4.0

### Patch Changes

- Updated dependencies [74940cc]
- Updated dependencies [525f5d9]
  - @walkeros/core@3.4.0

## 3.3.1

### Patch Changes

- b10144a: Collector auto-generated destination keys now use lowercase letters
  only (a-z, length 5) instead of base-36 (0-9a-z, length 4). `getId` gains an
  optional charset parameter; default behavior is unchanged so session IDs and
  other existing callers stay bit-for-bit identical.
- 206185a: Fix infinite recursion when registering `on('consent', ...)`
  handlers. The collector's `on()` helper previously re-broadcast to all source
  `on` handlers, causing self-re-registering consent handlers to recurse
  unbounded and crash the tab. `on()` now fires only the newly-registered
  callback against current state.
- 50e5d09: Fix release pipeline to embed the correct `__VERSION__` in published
  packages.
- 32ff626: Fix race in source cache MISS wrapper: `applyUpdate` promise was
  fire-and-forget, so a source fallback (e.g. express GIF default) could win
  `createRespond`'s first-call-wins race on the first request. `wrappedPush` now
  awaits the pending update before returning.
  - @walkeros/core@3.3.1

## 3.3.0

### Minor Changes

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

### Patch Changes

- Updated dependencies [2849acb]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
  - @walkeros/core@3.3.0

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
- a5d25bc: Transformer respond wrappers now propagate through the pipeline
- 884527d: Unify simulation for sources, destinations, and transformers through
  the push command.
  - All step types simulate via `push` with auto-env loading and call tracking
  - Add `--simulate transformer.X` to invoke a transformer directly with an
    event
  - Before chains run as mandatory preparation; next chains are skipped
  - Source simulation captures at the collector.push boundary, preserving the
    full before chain
  - Hooks (prePush/postDestinationPush) capture events instead of manual
    overrides
  - Timer interception flushes setTimeout/setInterval deterministically for
    async patterns (debounced batches, detached Promise chains)
  - MCP migrated to the push-based simulation pipeline
  - Legacy simulate code removed

### Patch Changes

- 8cdc0bb: Generalize queue flush: refresh user/globals/consent on queued events
  and flush after any state mutation command
- 9a99298: Add useHooks wrapping to store get/set/delete operations
- Updated dependencies [eb865e1]
- Updated dependencies [c0a53f9]
- Updated dependencies [f007c9f]
- Updated dependencies [bf2dc5b]
- Updated dependencies [da0b640]
  - @walkeros/core@3.2.0

## 3.1.1

### Patch Changes

- @walkeros/core@3.1.1

## 3.1.0

### Minor Changes

- df990d4: Unified source simulation input. All source simulation uses
  SourceInput { content, trigger?, env? } — one format for CLI, MCP, and tests.
  Removes legacy runSourceLegacy and deprecated SimulateSource fields. CLI gains
  --step flag. MCP flow_simulate drops example parameter (use flow_examples to
  discover, then provide event). flow_examples now returns trigger metadata.
  StepExample Zod schema aligned with TypeScript type.

### Patch Changes

- a9149e4: Add createTrigger to browser source examples following unified
  Trigger.CreateFn interface. Step examples migrated to HTML content format with
  trigger metadata. Collector simulate.ts updated with dual-path support for
  createTrigger and legacy triggers.
- Updated dependencies [dfc6738]
- Updated dependencies [966342b]
- Updated dependencies [bee8ba7]
- Updated dependencies [966342b]
- Updated dependencies [df990d4]
  - @walkeros/core@3.1.0

## 3.0.2

### Patch Changes

- @walkeros/core@3.0.2

## 3.0.1

### Patch Changes

- @walkeros/core@3.0.1

## 3.0.0

### Minor Changes

- b6c8fa8: Add stores as a first-class component type in Flow.Config. Stores get
  their own `stores` section in flow settings, a `collector.stores` registry,
  and `$store:storeId` env wiring in the bundler. Includes `storeMemoryInit` for
  Flow.Config compatibility and type widening in cache/file transformers.

### Patch Changes

- 499e27a: Fix double-queuing of denied events when all events lack consent
- 499e27a: Add sideEffects declarations to all packages for bundler tree-shaking
  support.
- a2aa491: Fix store reference resolution: env values from `$store:` now
  correctly resolve to initialized Store.Instance during transformer/destination
  push. Preserve config.env across transformer init lifecycle.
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

- fab477d: Replace union transformer return type with unified
  `Transformer.Result` object. Transformers now return `{ event }` instead of
  naked events, and can optionally include `respond` (for wrapping) or `next`
  (for branching). The `BranchResult` type and `__branch` discriminant are
  removed.
- Updated dependencies [fab477d]
  - @walkeros/core@2.1.1

## 2.1.0

### Minor Changes

- 2bbe8c8: Add destroy lifecycle method to all step types (sources,
  destinations, transformers) and shutdown command to collector
- 3eb6416: Add unified `env.respond` capability. Any step (transformer,
  destination) can now customize HTTP responses via
  `env.respond({ body, status?, headers? })`. Sources configure the response
  handler — Express source uses createRespond for idempotent first-call-wins
  semantics. CLI serve mode removed (superseded by response-capable flows).
- 026c412: Unified simulation API: single simulate() function replaces
  simulateSource/simulateDestination/simulateTransformer/simulateFlow. Built-in
  call tracking for destinations via wrapEnv. No bundling required for
  simulation.

### Patch Changes

- 02a7958: Add WARN log level (ERROR=0, WARN=1, INFO=2, DEBUG=3). Logger
  instances expose `warn()` method routed to `console.warn` and `json()` method
  for structured output. Config accepts optional `jsonHandler`. MockLogger
  includes both as jest mocks. CLI logger unified with core logger via
  `createCLILogger()` factory.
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

## 2.0.0

### Minor Changes

- 32bfc92: Add transformer chain branching support

### Patch Changes

- Updated dependencies [7b2d750]
  - @walkeros/core@1.4.0

## 1.2.0

### Minor Changes

- a4cc1ea: Add collector.status for per-source and per-destination delivery
  tracking

### Patch Changes

- 9599e60: Fix silent event loss when destination processes queued events with
  mixed consent states
- Updated dependencies [a4cc1ea]
  - @walkeros/core@1.3.0

## 1.1.3

### Patch Changes

- e9c9faa: Fix transformer chain next property not being preserved during
  initialization

  The `initTransformers` function was not calling `extractChainProperty` to
  merge the definition-level `next` value into the transformer's config. This
  caused `walkChain` to only resolve the first transformer in any chain,
  breaking `destination.before` chains like
  `filter -> fingerprint -> geo -> sessionEnricher`.

## 1.1.2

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

- Updated dependencies [7ad6cfb]
  - @walkeros/core@1.2.2

## 1.1.1

### Patch Changes

- Updated dependencies [6256c12]
  - @walkeros/core@1.2.1

## 1.1.0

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

### Patch Changes

- Updated dependencies [f39d9fb]
- Updated dependencies [888bbdf]
  - @walkeros/core@1.2.0

## 1.0.1

### Patch Changes

- b65b773: Queue on() events until destination init completes

  Destinations now receive `on('consent')` and other lifecycle events only after
  `init()` has completed. Previously, `on()` was called before `init()`,
  requiring workarounds like gtag's `initializeGtag()` call inside its `on()`
  handler.

  Also renamed queue properties for clarity:
  - `destination.queue` → `destination.queuePush`
  - `destination.onQueue` → `destination.queueOn`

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
