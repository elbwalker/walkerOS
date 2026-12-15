# @walkeros/mcp

## 4.11.0

### Patch Changes

- 1c05d55: When the app answers `202`, a request that waits for a person's
  confirmation such as deleting a project, `walkeros api` now prints
  `waiting for confirmation: <url>` on stderr after the body, so a script or an
  agent no longer reads it as done; the exit code stays 0. The local MCP server
  now closes its user-data envelope against a closing tag in any case, and
  `package_search` and `package_get` declare an object output. To run a saved
  flow on the local MCP server, save it to a file with
  `walkeros api GET /api/projects/{projectId}/flows/{flowId}`: the hosted config
  link is gone.
- Updated dependencies [1c05d55]
- Updated dependencies [275f454]
- Updated dependencies [a6950ee]
  - @walkeros/cli@4.11.0
  - @walkeros/core@4.11.0

## 4.10.1

### Patch Changes

- c65a5bd: `walkeros telemetry enable` now prints what is sent, to whom, for how
  long and how to withdraw, and `walkeros telemetry disable` deletes the
  installation id. A running CLI command or MCP server reads the choice before
  each event, so it stops sending at once after opting out.
- b379c81: `flow_examples` resolves a flow's step packages once per flow.
- Updated dependencies [b379c81]
- Updated dependencies [c65a5bd]
- Updated dependencies [c65a5bd]
- Updated dependencies [6c1fe92]
- Updated dependencies [b379c81]
- Updated dependencies [b379c81]
  - @walkeros/cli@4.10.1
  - @walkeros/core@4.10.1

## 4.10.0

### Patch Changes

- ffd9795: A server flow lists the web flows it serves in `config.bundle.flows`.
  `walkeros bundle`, `flow_bundle` and manifest builds build each one beside the
  server bundle or into its archive, and a manifest can upload each as an output
  of its own. `walkeros validate` checks the listing.
- Updated dependencies [3a4d76a]
- Updated dependencies [61030f8]
- Updated dependencies [3a4d76a]
- Updated dependencies [3a4d76a]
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
- Updated dependencies [ffd9795]
- Updated dependencies [425c9b0]
- Updated dependencies [777c48d]
- Updated dependencies [f1745d7]
  - @walkeros/cli@4.10.0
  - @walkeros/core@4.10.0

## 4.9.0

### Minor Changes

- fa46337: A mapping rule's `consent` is enforced on top of the destination's:
  matched events wait (web) or are skipped (server) until both are granted; a
  source drops them. Destinations select the rule as the event enters, so
  `before` chains, `state` and `policy` no longer change it; a `before` rename
  onto another rule logs ERROR `rule-not-applied`. walker.js grows about 1.3 KB.

### Patch Changes

- 5313635: `flow_examples` reads a step's package examples at the version or
  local path the flow pins, the package `flow_bundle` installs, and names that
  version on each package example. A step whose package cannot be read is listed
  in the warnings instead of being left out unseen.
- 5313635: `@walkeros/core` exports the `StepType` type, the kind of a step
  package (`source`, `transformer`, `destination` or `store`), read from
  `STEP_TYPES` on `@walkeros/core/dev`. `StepKind`, `FlowStepType` and `stepId`
  use it, as do the step kinds `resolveExportName` in `@walkeros/cli` and the
  simulate tool of `@walkeros/mcp` take, so the kinds are listed in one place.
- Updated dependencies [a67546d]
- Updated dependencies [1306d8a]
- Updated dependencies [34fd225]
- Updated dependencies [5313635]
- Updated dependencies [1306d8a]
- Updated dependencies [34fd225]
- Updated dependencies [5313635]
- Updated dependencies [1306d8a]
- Updated dependencies [fa46337]
- Updated dependencies [5313635]
- Updated dependencies [5313635]
- Updated dependencies [5313635]
- Updated dependencies [5313635]
- Updated dependencies [ebe013e]
- Updated dependencies [1fb57b0]
- Updated dependencies [125bbea]
- Updated dependencies [34fd225]
- Updated dependencies [fa46337]
- Updated dependencies [1306d8a]
- Updated dependencies [5313635]
  - @walkeros/core@4.9.0
  - @walkeros/cli@4.9.0

## 4.8.2

### Patch Changes

- 2374f54: The `walkeros://reference/packages` resource answers
  `{ catalog, count, warnings? }` instead of a bare array, so a failed npm
  search appears as a warning and a partial catalog is never read as an empty
  one.
- Updated dependencies [2374f54]
- Updated dependencies [2374f54]
- Updated dependencies [dbb558d]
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
  - @walkeros/cli@4.8.2
  - @walkeros/core@4.8.2

## 4.8.1

### Patch Changes

- 3fe7668: `frame_manage` returns the frames a frame shows as `links` and its
  variant group as `variantSetId`. `parentId`, `extends` and `placements` are
  gone from its output, from the exported frame types and from what the CLI's
  `listFrames`, `listPageFrames` and `getFrame` return. A page read returns that
  page's frames only. `FRAME_HINT_EXTENDS_BASE` is now
  `FRAME_HINT_FOLLOW_LINKS`. Needs the walkerOS app release that serves links.
- 3018f06: The `walkeros://reference/examples` resource now ships inside the
  package, so it also works when a host bundles the MCP server. Before, a
  bundled server answered `Example not found` instead of the complete flow
  example, because it looked the file up on disk at runtime.
- c2c0937: New `walkeros api` sends any request to the walkerOS app API,
  `walkeros api ls` lists its operations, `walkeros auth token` prints your
  token. The typed remote commands (projects, flows, deploy, previews, observe,
  feedback) and their programmatic functions are gone. The local MCP server
  keeps the flow tools; saved flows and deployments move to the hosted server at
  app.walkeros.io/api/mcp.
- Updated dependencies [3fe7668]
- Updated dependencies [c2c0937]
- Updated dependencies [1062e99]
  - @walkeros/cli@4.8.1
  - @walkeros/core@4.8.1

## 4.8.0

### Minor Changes

- 421233d: `deploy_manage` and `flow_manage` `preview_create` take the settings
  identifier as `settingsName`. `flowName` is only a display name in results.
  Unknown input keys on these two tools are now rejected instead of ignored.

### Patch Changes

- 5593d7b: Frames belong to a flow: `frame_manage` (list, page and get) and the
  CLI frame reads now take the `flowId` of the flow they live in. Deleting a
  flow also deletes its frames.

  A frame read also returns `lastSavedVersion`, `lastSavedNumber` and
  `markupAssetId`, so a client can tell whether a frame has changed since it was
  last saved as a version.

- Updated dependencies [7132619]
- Updated dependencies [5593d7b]
- Updated dependencies [421233d]
- Updated dependencies [5593d7b]
- Updated dependencies [5593d7b]
  - @walkeros/core@4.8.0
  - @walkeros/cli@4.8.0

## 4.7.2

### Patch Changes

- 98398fe: `setDefaultProject` (MCP `project_manage set_default`) now needs a
  credential instead of just a config file, works with only `WALKEROS_TOKEN`
  set, and refuses while `WALKEROS_PROJECT_ID` names another project. The local
  MCP server now uses `WALKEROS_PROJECT_ID` when a call names no project. New
  export: `resolveProjectId()`.
- ff23953: A tool refused for a missing role, scope or feature no longer
  suggests logging in; that hint now appears only when the login is rejected or
  missing. Project commands now report error codes such as `FORBIDDEN` in the
  machine-readable error line and show upgrade instructions when the app needs a
  newer CLI.
- 98398fe: `flow_manage list` without a `projectId` now wraps project and flow
  names in `<user_data>`, like the list of one project, and both lists wrap a
  flow's summary. Settings names stay literal.
- 98398fe: `ToolClient.credentialSource()` can return `'host'` for a door the
  host authenticates per request. There, `auth` reports the connection as logged
  in, answers `login` with "no login needed" and refuses `logout`. The `auth`
  tool no longer changes `process.env`; the local door clears `WALKEROS_TOKEN`
  itself. `auth logout` answers `loggedOut: false` when a credential is still
  there afterwards, such as a session stored by a parallel login.
- 98398fe: MCP tool results are always an object: `mcpResult` answers a list as
  `{ items }` and a bare value as `{ value }` instead of a bare or spread array,
  and `project_manage list` always answers `{ projects }`.
- 98398fe: The MCP server instructions now name exactly which mapping fields
  apply at a transformer and which do nothing there.
- ff23953: The MCP setup-mapping prompt, the MCP instructions, the schema
  descriptions and the flow-complete example no longer claim that a mapping
  rule's `consent` gates events. A rule's `consent` is not enforced yet; to
  require consent for a destination, set `consent` in the destination's config.
- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
- Updated dependencies [ff23953]
- Updated dependencies [98398fe]
- Updated dependencies [ff23953]
- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
  - @walkeros/core@4.7.2
  - @walkeros/cli@4.7.2

## 4.7.1

### Patch Changes

- 91e9aeb: New `walkeros diagnostics` command shows the CLI version, app URL,
  app health and an API compatibility verdict checked per operation against the
  live app; the MCP `diagnostics` tool reports it too and
  `walkeros://reference/openapi` serves the live document. `compareContract` and
  `ContractComparison` are reshaped, `annotateErrorWithDrift` is removed, and
  deployment listing rejects an unknown `status` or `type`.
- 91e9aeb: The `ObserveSessionResult` type now includes `configSnapshot`,
  `serverEndpoint` and `createdBy`, which the app already returns for every
  Observe session.
- Updated dependencies [91e9aeb]
- Updated dependencies [0635330]
- Updated dependencies [bd511d0]
- Updated dependencies [0635330]
- Updated dependencies [91e9aeb]
  - @walkeros/cli@4.7.1
  - @walkeros/core@4.7.1

## 4.7.0

### Minor Changes

- 64b06de: Packages with several exports, such as the GCP and AWS sources and
  destinations, now publish a settings schema per export. `walkeros validate`
  and MCP `package_get` use the schema of the export a step imports. Pub/Sub,
  BigQuery, SNS and SQS steps pinned to this release or later are checked
  instead of skipped; older pins still report a skip.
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
- 74821ed: Simulate starts only the simulated step, and a simulated transformer
  continues through its `next`. Source simulations list the commands a source
  issues as `elb` calls; `--page-url` sets the web page. Express flows need no
  port. Packages with several exports use per-export examples and mocks, and a
  destination without a mock env is refused instead of calling the vendor.
- 74821ed: `walkeros validate` prints a `Scope:` line and returns
  `details.scope` instead of `details.validatedFlow`, `details.skipped` for
  checks that did not run and `details.deferred` for values known only at
  runtime. Skips never read as passed. Every finding has a stable `code`.
  `--strict` fails on warnings or skips (exit 2), and `validate()` and
  `flow_validate` with `strict` return `valid: false`; `flow_validate` also
  accepts `offline`.

### Patch Changes

- 74821ed: New `collector.next`: a transformer chain run once per event before
  the destinations; a `stop` there drops it for all of them. Routes in every
  chain field can drop an event with `{ stop: true }`, optionally gated by
  `match`. A route `match` reads `{ ingest, event }` when the event reaches it.
  New `getRouteGraph`; `getNextSteps(spec, root)` requires its root.
- ef02916: `frame_manage` returns Tag Mode marks as a flat `tags` list plus the
  frame's `note`. Tag `id`, `parentId` and `threadRef` come back literal when
  they have the app's id shape, so an agent can rebuild the tag tree and pass a
  tag id to `hub_manage` as `markId`. Other strings and non-identifier keys stay
  wrapped.
- 5a210e1: MCP tools validate their input against their input schema when called
  directly through `createToolHandlers`, as they already were over the MCP
  transport. Invalid input returns an error result naming each field instead of
  running on.
- 74821ed: Simulate and push output, CLI and flow logs, and the MCP
  `flow_simulate` and `flow_push` results mask the values of secrets a flow
  references, also inside JSON strings, numbers and URLs. `scrubSecrets` takes
  `known`, the CLI logger `knownSecrets`, and `scrubJson` replaces
  `maskKnownNumbers`. MCP `flow_push` and `flow_simulate` read their config
  once; a config that cannot be read stops the run.
- Updated dependencies [786a860]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [06b498a]
- Updated dependencies [74821ed]
- Updated dependencies [64b06de]
- Updated dependencies [64b06de]
- Updated dependencies [74821ed]
- Updated dependencies [4b4937f]
- Updated dependencies [5a210e1]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [b1e5aa5]
- Updated dependencies [74821ed]
- Updated dependencies [06b498a]
- Updated dependencies [74821ed]
- Updated dependencies [050d776]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [e860006]
- Updated dependencies [4b4937f]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [74821ed]
- Updated dependencies [4f89234]
  - @walkeros/cli@4.7.0
  - @walkeros/core@4.7.0

## 4.6.1

### Patch Changes

- 0f4c046: `@walkeros/mcp` now reads, bundles and runs flows through a
  capability runtime. Embedders get the hosted runtime by default: inline JSON
  and saved flow ids only, no local files, URLs, or in-process bundling,
  simulation and push. Pass `runtime: createLocalRuntime()` to keep local file,
  URL and execution behaviour; the stdio binary does so and is unchanged.
  `flow_simulate` is no longer annotated read-only.
  - @walkeros/cli@4.6.1
  - @walkeros/core@4.6.1

## 4.6.0

### Minor Changes

- fd5949e: Tools now hand back an `appUrl` link to the screen they are talking
  about. `flow_manage` get and create link the flow page, `deploy_manage` deploy
  and get link the deployment, and `hub_manage` releases, threads and step
  history link the release history or the step. Links are absolute, built from
  the base URL the connected door reports, and omitted rather than guessed when
  the address cannot be built. `deploy_manage` deploy now also passes an
  explicit `projectId` through to the deploy itself, so it no longer deploys
  into the default project when one was named.
- 23e9034: The `auth` tool logs in through the standard device authorization
  grant and keeps the session refreshed.

  Breaking, for anyone implementing `ToolClient`: `resolveToken` is replaced by
  `credentialSource`, `deleteConfig` by an async `logout` that revokes the
  session before dropping it, and `requestDeviceCode`/`pollForToken` return the
  CLI's device authorization types.

### Patch Changes

- fd5949e: `fetchHealth` and `compareContract` accept an optional base URL, so a
  caller that is not the local CLI can probe its own backend instead of the one
  resolved from `WALKEROS_APP_URL` and the CLI config file. Omitting it keeps
  today's resolution.

  `diagnostics` passes the app URL it reports, so the contract verdict and
  `appUrl.resolved` always describe the same backend. A hosted MCP no longer
  probes production while naming its own deployment.

- fd5949e: `diagnostics` reports the app URL the tool client actually talks to,
  so a hosted MCP names its own deployment instead of the local CLI's default.

  `ToolClient` gains a required `appBaseUrl()` method returning that base
  without a trailing slash, so a custom implementation of that interface must
  add it.

- 403ff6c: The MCP server carries `hub_manage`, which reads a flow's release
  history, its rationale and the threads on it, and a read-only `frame_manage`,
  which reads the frames of a measurement plan. The CLI gains the matching
  programmatic calls. `ToolClient` gains eleven required methods, so a custom
  implementation of that interface must add them.
- fd5949e: A tool call with no project now names how to fix it, instead of
  stating that a project is missing and stopping there. Five more `flow_manage`
  actions (`update`, `delete`, `duplicate`, `preview_get`, `preview_delete`)
  resolve the selected project first, so they no longer fail with a raw server
  error when `projectId` is omitted.
- Updated dependencies [8802281]
- Updated dependencies [fd5949e]
- Updated dependencies [403ff6c]
- Updated dependencies [23e9034]
  - @walkeros/cli@4.6.0
  - @walkeros/core@4.6.0

## 4.5.0

### Patch Changes

- 3571ca1: Add package READMEs and npm keywords. The MCP packages now ship
  install instructions for Claude Code, Cursor, and VS Code plus MCP registry
  metadata (mcpName).
- Updated dependencies [3571ca1]
- Updated dependencies [f7536a6]
- Updated dependencies [5977896]
- Updated dependencies [63845bb]
- Updated dependencies [79cdcb0]
- Updated dependencies [756b571]
  - @walkeros/cli@4.5.0
  - @walkeros/core@4.5.0

## 4.4.0

### Minor Changes

- 393b942: `observe_journeys` now passes the `unattributed` integrity summary
  through alongside `journeys` and `gaps`, so an agent sees the records that
  could not be attributed to any event rather than a silently short list. A
  non-empty array means telemetry was lost; an absent one means there was
  nothing to report.

### Patch Changes

- Updated dependencies [6c89afb]
- Updated dependencies [393b942]
- Updated dependencies [034b1de]
- Updated dependencies [d00e2bd]
  - @walkeros/core@4.4.0
  - @walkeros/cli@4.4.0

## 4.3.2

### Patch Changes

- a32ac49: Agents can now open, inspect, and end an Observe session on a flow
  with the new `observe_session` tool. It reports per-arm state, records
  received, and expiry, and a preview grant minted while the flow is observed
  pairs with that Observe session automatically. Read the events with
  `observe_journeys`.
- Updated dependencies [a32ac49]
  - @walkeros/cli@4.3.2
  - @walkeros/core@4.3.2

## 4.3.1

### Patch Changes

- Updated dependencies [f2030ab]
- Updated dependencies [f2030ab]
- Updated dependencies [2d6ab82]
- Updated dependencies [747e42f]
  - @walkeros/cli@4.3.1
  - @walkeros/core@4.3.1

## 4.3.0

### Minor Changes

- 1559e17: The `preview_regrant` action now works over the CLI-backed MCP
  client: mint a fresh, origin-bound activation grant for an existing preview,
  optionally bound to an Observe session via `sessionId`. `preview_create` with
  a `siteUrl` now mints a real activation grant instead of returning no
  activation URL.
- 98801c9: Flow observation records now assemble into per-event journeys
  spanning web and server flows, each hop showing input, output, and status,
  with loss flagged; the `observe_journeys` MCP tool exposes the same journeys
  to agents. Batching destinations now emit per-event records, and live-web
  vendor calls are captured when a destination reaches its callable through
  `getEnv`, though batched sends stay uncaptured.

### Patch Changes

- Updated dependencies [07f0255]
- Updated dependencies [e01036e]
- Updated dependencies [e01036e]
- Updated dependencies [e01036e]
- Updated dependencies [1559e17]
- Updated dependencies [06c93b4]
- Updated dependencies [98801c9]
- Updated dependencies [f8408fd]
- Updated dependencies [907eed0]
- Updated dependencies [9506e3e]
  - @walkeros/cli@4.3.0
  - @walkeros/core@4.3.0

## 4.2.1

### Patch Changes

- b03bfce: The `deploy_manage` tool now matches its real behavior: `deploy`
  honors `wait`, `delete` removes an active deployment, and `list` accepts
  `cursor` and `limit` for pagination. A failed deployment surfaces its error
  reason so an assistant can report why a deploy did not succeed.
- Updated dependencies [b03bfce]
- Updated dependencies [ec84331]
- Updated dependencies [4809699]
- Updated dependencies [5cbcd23]
- Updated dependencies [5cbcd23]
- Updated dependencies [5cbcd23]
- Updated dependencies [31c6858]
- Updated dependencies [d1b41ca]
- Updated dependencies [0a8a08b]
- Updated dependencies [8afb7cc]
- Updated dependencies [8afb7cc]
  - @walkeros/cli@4.2.1
  - @walkeros/core@4.2.1

## 4.2.0

### Minor Changes

- 9d066cc: The MCP now loads flows by ID, requires the `flow_simulate` `step`
  parameter it always enforced, and adds a `diagnostics` tool reporting client
  and CLI versions plus backend reachability. Package discovery returns a
  complete catalog with a warning when a source degrades, instead of silently
  caching partial results, and returned flow configs are round-trip safe
  (structural values stay literal). The demo source can now be simulated as a
  source step; the CLI also exports `VERSION` and `resolveAppUrl` and clears a
  deleted default project.
- 6a72a32: The MCP `flow_simulate` and `flow_bundle` tools now accept a cloud
  flow id as `configPath`, so you can simulate or bundle a saved flow without a
  manual file round-trip, and repeated simulations reuse a prebuilt bundle for
  faster runs. Loading or fetching a flow with no default project set now
  returns a clear "no default project" error, and `flow_examples` surfaces a
  referenced package's shipped examples when a step has none inline. Bundle
  stats now report the real total bundle size and list package names instead of
  a per-package estimate, and the GA4 transformer documents its wiring contract
  via package hints.
- 9d066cc: Preview creation can now target a deployed version: pass
  `source: { kind: 'deployment-version', deploymentVersionId }` to
  `createPreview` (CLI) or the MCP `flow_manage` `preview_create` action to
  preview what's live instead of the flow's draft. Deleting a preview no longer
  errors on the empty `204 No Content` response and resolves to a confirmation
  record.
- e8f6909: Add a `secret_manage` MCP tool (and matching CLI functions) to manage
  a flow's secrets. List secret metadata, create, rotate, and delete secrets
  that flow steps reference as `$env.<NAME>`. Values are write-only: encrypted
  at rest and never returned or logged.

### Patch Changes

- 6a72a32: Source simulation gains a `collector` step that runs the real
  collector enrichment and returns the fully enriched event. Transformer
  simulation now accepts an optional raw `ingest` so request decoders like GA4
  can be tested standalone by supplying a `url`. The `flow_simulate` MCP tool
  accepts the new collector step and the transformer `ingest` input.
- Updated dependencies [e8f6909]
- Updated dependencies [76d32c1]
- Updated dependencies [654ba38]
- Updated dependencies [5b1a134]
- Updated dependencies [908d6f0]
- Updated dependencies [e8f6909]
- Updated dependencies [b98474f]
- Updated dependencies [59aa9e1]
- Updated dependencies [f4a9013]
- Updated dependencies [d65bbde]
- Updated dependencies [e8f6909]
- Updated dependencies [d39a6a1]
- Updated dependencies [9d066cc]
- Updated dependencies [6a72a32]
- Updated dependencies [9d066cc]
- Updated dependencies [c27d3c1]
- Updated dependencies [654ba38]
- Updated dependencies [e8f6909]
- Updated dependencies [6a72a32]
- Updated dependencies [3eb2467]
- Updated dependencies [5b1a134]
- Updated dependencies [e2a60ae]
- Updated dependencies [23d4b86]
- Updated dependencies [18c9469]
  - @walkeros/cli@4.2.0
  - @walkeros/core@4.2.0

## 4.1.2

### Patch Changes

- @walkeros/cli@4.1.2
- @walkeros/core@4.1.2

## 4.1.1

### Patch Changes

- ddcd56e: The project, flow, and deployment list operations now accept optional
  `cursor` and `limit` arguments and return a `nextCursor` to fetch the next
  page. Listing without these arguments is unchanged and returns all results. In
  the MCP, the `project_manage`, `flow_manage`, and `deploy_manage` tools expose
  `cursor` and `limit` on their `list` action.
- Updated dependencies [c1a4188]
- Updated dependencies [b0279ee]
- Updated dependencies [ddcd56e]
- Updated dependencies [b0279ee]
- Updated dependencies [0b7f494]
  - @walkeros/cli@4.1.1
  - @walkeros/core@4.1.1

## 4.1.0

### Minor Changes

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

### Patch Changes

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

- adeebea: Route grammar: rename `case` to `one` (first-match dispatch) and add
  `many` (all-match parallel fan-out, pre-collector only). `many` terminates the
  main chain and is rejected at post-collector positions (`destination.before`,
  `destination.next`); use multiple destinations for post-collector fan-out.
  `RouteCaseConfig` is renamed to `RouteOneConfig`; no aliases.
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
  - @walkeros/cli@4.1.0

## 4.0.2

### Patch Changes

- Updated dependencies [a6a0ea7]
  - @walkeros/core@4.0.2
  - @walkeros/cli@4.0.2

## 4.0.1

### Patch Changes

- 03d7055: Merge `definitions` into `variables`. Single concept, single syntax
  `$var.name(.deep.path)?`. Whole-string references preserve native type; inline
  interpolation requires scalars. Deep paths and recursive resolution with cycle
  detection now supported. `Flow.Definitions`, `Flow.Primitive`, and the `$def.`
  reference syntax are removed.
- Updated dependencies [abfb0bb]
- Updated dependencies [ed304b4]
- Updated dependencies [e4b6cf4]
- Updated dependencies [381dfe7]
- Updated dependencies [1524275]
- Updated dependencies [03d7055]
  - @walkeros/cli@4.0.1
  - @walkeros/core@4.0.1

## 4.0.0

### Major Changes

- 0ffb1d3: Remove dead `bundleRemote()` and add OpenAPI drift detection.

  Breaking changes:
  - Removed `bundleRemote()` export from `@walkeros/cli`. The corresponding
    `/api/bundle` endpoint was removed from the walkerOS app on 2026-04-08, so
    this function had been silently broken in production for ~3 weeks. Local
    bundling via `bundle()` is unaffected.
  - Removed `remote` and `content` options from the MCP `flow_bundle` tool. The
    tool now bundles locally only.

  New:
  - Added `npm run -w @walkeros/cli validate:openapi-spec` script that diffs the
    checked-in `packages/cli/openapi/spec.json` against the live app's OpenAPI
    document. Detects drift between the walkerOS-side type contract and the
    actual API. Wired into PR-time CI, daily cron, and a pre-commit lint-staged
    hook. All layers are gated on a `WALKEROS_APP_URL` secret and skip silently
    when unset, so the change ships safely without configuration. To activate:
    set `WALKEROS_APP_URL` in repo secrets pointing to a deployed app instance.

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

### Minor Changes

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

- 78b651a: Explicit opt-in anonymous usage telemetry for CLI and MCP. Telemetry
  is off by default; users opt in with `walkeros telemetry enable` and out with
  `walkeros telemetry disable`. No persistent identifier is written before
  opt-in. No ingest endpoint ships in this release: opting in records consent
  locally; emission begins when a managed endpoint is released. The data
  contract lives at `packages/cli/src/telemetry/flow.json`.
- 6422b9b: Add `flowId` filter to CLI `listDeployments` and redesign the MCP
  `deploy_manage` tool around it.

  **CLI (`@walkeros/cli`):**
  - `listDeployments({ projectId?, type?, status?, flowId? })` now forwards
    `flowId` as a query parameter to `GET /api/projects/{id}/deployments`.
  - New helper `deleteDeploymentByFlowId({ projectId?, flowId, slug? })` deletes
    the active deployment for a flow, surfacing a `DeploymentAmbiguityError`
    (code `MULTIPLE_DEPLOYMENTS`, with a `details[]` list) when a flow has more
    than one active deployment and no slug was supplied.

  **MCP (`@walkeros/mcp`) breaking:**
  - `deploy_manage`'s `get`, `delete`, and `list` actions now take
    `{ projectId?, flowId, slug? }`. The old `id` parameter has been removed.
    `flowId` is required for `get`/`delete` and optional for `list`.
    Soft-deleted deployments are always excluded.
  - When a flow has multiple active deployments and `slug` is not provided,
    `get`/`delete` return a `MULTIPLE_DEPLOYMENTS` error with a `details[]` list
    of `{ slug, type, status, updatedAt }` entries so the caller can pick one.
    `deploy` action is unchanged.

- c9f55cc: Add `flowCanvasResult` helper + `FlowCanvasToolResult` /
  `FlowCanvasPayload` / `SuggestionTile` types for UI-renderable tool outputs.
  `flow_manage` actions `get` / `create` / `update` now return a
  `kind: 'flow-canvas'` payload with optional suggestion tiles so chat clients
  can render the flow graph inline.
- 6afa2fd: Split `@walkeros/mcp` into a library entry (server factory plus
  `ToolClient` abstraction) and a thin stdio binary. The package now exports
  `createWalkerOSMcpServer`, `HttpToolClient`, `createStreamableHttpHandler`,
  `TOOL_DEFINITIONS`, and the `ToolClient` interface so host applications can
  mount walkerOS MCP tools over HTTP (e.g. from a Next.js Route Handler) or
  consume them directly from non-MCP runtimes (e.g. Vercel AI SDK adapters). The
  `walkeros-mcp` stdio binary is unchanged for end users; importing
  `@walkeros/mcp` programmatically no longer auto-starts stdio.
- c9f55cc: Tool handlers now wrap user-writable strings (flow/project names,
  config fields, validation messages) in `<user_data>…</user_data>` delimiters
  so chat consumers can keep prompt-injection defence-in-depth. Two new
  utilities are exported: `wrapUserData(s)` and `redactNestedStrings(obj)`.
- Updated dependencies [0ffb1d3]
- Updated dependencies [ca237ef]
- Updated dependencies [6422b9b]
- Updated dependencies [78b651a]
- Updated dependencies [6422b9b]
- Updated dependencies [93ea9c4]
- Updated dependencies [465775c]
- Updated dependencies [942a7fe]
- Updated dependencies [cfc7469]
- Updated dependencies [8e06b1f]
- Updated dependencies [3d50dd6]
- Updated dependencies [1ef33d9]
  - @walkeros/cli@4.0.0
  - @walkeros/core@4.0.0

## 3.4.2

### Patch Changes

- 2d25eda: Replace `api` mega-tool with four focused management tools: `auth`
  (device code login), `project_manage`, `flow_manage`, and `deploy_manage`.
  Enforce strict CLI/MCP separation of concern — MCP no longer reads config
  files or checks env vars directly. All tools are always registered regardless
  of auth state.

  CLI exports new functions: `requestDeviceCode`, `pollForToken`,
  `setDefaultProject`, `getDefaultProject`, `listAllFlows`,
  `setFeedbackPreference`, `getFeedbackPreference`, `resolveToken`,
  `deleteConfig`.

  Preview CRUD (`preview_list`, `preview_get`, `preview_create`,
  `preview_delete`) is now part of `flow_manage` — previews are a flow-scoped
  concern and belong alongside the flow lifecycle actions rather than in a
  separate tool.

- Updated dependencies [2d25eda]
- Updated dependencies [cb4c069]
  - @walkeros/cli@3.4.2
  - @walkeros/core@3.4.2

## 3.4.1

### Patch Changes

- caea905: Add `preview.list`, `preview.get`, `preview.create`, and
  `preview.delete` actions to the `api` tool. When `siteUrl` is provided to
  `preview.create`, the response includes a ready-to-open `activationUrl` and
  `deactivationUrl`.
- 12adf24: Step examples can now carry a `title`, `description`, and `public`
  flag. Non-public examples stay hidden from the docs and AI tools so first-time
  visitors see only the canonical ones.
- Updated dependencies [caea905]
- Updated dependencies [caea905]
- Updated dependencies [12adf24]
- Updated dependencies [75aa26b]
  - @walkeros/cli@3.4.1
  - @walkeros/core@3.4.1

## 3.4.0

### Minor Changes

- 9f97bdd: Clients now send `User-Agent`, `X-WalkerOS-Client`, and
  `X-WalkerOS-Client-Version` on every request to the walkerOS app. When the app
  returns `426 Upgrade Required`, the CLI prints the required version + upgrade
  instruction and exits with code 2; the MCP surfaces the same info in tool
  errors. Set `WALKEROS_CLIENT_TYPE=runner` to have the CLI binary identify as a
  long-lived runner instead of an interactive CLI (used by the runtime image so
  runners are distinguishable from interactive sessions).

### Patch Changes

- Updated dependencies [1a0f8f2]
- Updated dependencies [9f97bdd]
- Updated dependencies [74940cc]
- Updated dependencies [525f5d9]
  - @walkeros/cli@3.4.0
  - @walkeros/core@3.4.0

## 3.3.1

### Patch Changes

- Updated dependencies [62f6a38]
  - @walkeros/cli@3.3.1
  - @walkeros/core@3.3.1

## 3.3.0

### Patch Changes

- Updated dependencies [2849acb]
- Updated dependencies [08c365a]
- Updated dependencies [ae02457]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
  - @walkeros/cli@3.3.0
  - @walkeros/core@3.3.0

## 3.2.0

### Minor Changes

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

- b826b5f: Improve flow_simulate tool description, warnings, and prompts to
  explain require, consent, mapping, and policy behavior. Agents using the MCP
  now get actionable guidance when destinations are pending or events are
  silently skipped.
- Updated dependencies [eb865e1]
- Updated dependencies [f55fc1d]
- Updated dependencies [bbbeba1]
- Updated dependencies [c0a53f9]
- Updated dependencies [f007c9f]
- Updated dependencies [7d1a268]
- Updated dependencies [616b9b2]
- Updated dependencies [bf2dc5b]
- Updated dependencies [91159be]
- Updated dependencies [da0b640]
- Updated dependencies [2cc1b54]
- Updated dependencies [a0b019f]
- Updated dependencies [431be04]
- Updated dependencies [884527d]
  - @walkeros/core@3.2.0
  - @walkeros/cli@3.2.0

## 3.1.1

### Patch Changes

- 031be8b: Remove summary parameter from mcpResult — tool results now always
  return full JSON data in content text instead of a lossy one-liner
- Updated dependencies [a5d98d2]
  - @walkeros/cli@3.1.1
  - @walkeros/core@3.1.1

## 3.1.0

### Minor Changes

- dfc6738: MCP api tool: replace overloaded `id` param with explicit `projectId`
  and `flowId`. CLI functions now throw structured ApiError with code and
  details from the API response. mcpError forwards structured error data to MCP
  clients.
- 966342b: Add mergeConfigSchema to core and integrate into MCP package_get
  tool.

  package_get now returns schemas.config — a merged JSON Schema combining base
  config fields (require, consent, logger, mapping, etc.) from core with the
  package's typed settings schema. Runtime-only fields (env, onError, onLog) are
  excluded.

- 5799262: Fix MCP issues from user feedback: add 'entry' to validate output
  type, include version in feedback payload, require Node >=20, support inline
  JSON in loadJsonConfig for sandboxed environments
- bee8ba7: Replace hardcoded package registry with live npm search. Package
  catalog is now fetched dynamically from npm and enriched with walkerOS.json
  metadata from CDN.

  Change platform type from string to array. Packages declare platform as
  ["web"], ["server"], or ["web", "server"]. Empty array means
  platform-agnostic. The normalizePlatform utility handles backwards
  compatibility with the old string format from already-published packages.

  Remove outputSchema from package_get to prevent SDK validation crashes on
  unexpected field values.

- df990d4: Unified source simulation input. All source simulation uses
  SourceInput { content, trigger?, env? } — one format for CLI, MCP, and tests.
  Removes legacy runSourceLegacy and deprecated SimulateSource fields. CLI gains
  --step flag. MCP flow_simulate drops example parameter (use flow_examples to
  discover, then provide event). flow_examples now returns trigger metadata.
  StepExample Zod schema aligned with TypeScript type.

### Patch Changes

- Updated dependencies [fc67b30]
- Updated dependencies [357aa95]
- Updated dependencies [dfc6738]
- Updated dependencies [966342b]
- Updated dependencies [5799262]
- Updated dependencies [bee8ba7]
- Updated dependencies [966342b]
- Updated dependencies [8e687a6]
- Updated dependencies [df990d4]
  - @walkeros/cli@3.1.0
  - @walkeros/core@3.1.0

## 3.0.2

### Patch Changes

- afd4d07: Add feedback command and MCP tool for sending user feedback
- 78ed476: Improve MCP guidance: source-output-first mapping, ingest awareness,
  concise warnings, source-agnostic tools
- Updated dependencies [afd4d07]
  - @walkeros/cli@3.0.2
  - @walkeros/core@3.0.2

## 3.0.1

### Patch Changes

- 86c81d1: Add default export to server-transformer-fingerprint and exports
  metadata to multi-service packages for bundler named import support
- Updated dependencies [86c81d1]
  - @walkeros/cli@3.0.1
  - @walkeros/core@3.0.1

## 3.0.0

### Minor Changes

- 1fe337a: Add hints field to walkerOS.json for lightweight AI-consumable
  package context.

  Packages can now export a `hints` record from `src/dev.ts` containing short
  actionable tips with optional code snippets. Hints are serialized into
  `walkerOS.json` by buildDev() and surfaced via the MCP `package_get` tool.

  Pilot: BigQuery destination includes hints for authentication, table setup,
  and querying.

- c73ef22: Redesign MCP flow server into unified orchestrator
  - Rename tools to flow\_\* prefix (flow_validate, flow_bundle, flow_simulate,
    flow_push, flow_examples)
  - Replace flow_init with flow_load (load existing or create new flows)
  - Convert flow_schema tool to walkeros://reference/flow-schema resource
  - Add 8 reference resources (event-model, mapping, consent, variables,
    contract, api, packages, flow-schema)
  - Merge 17 API tools into single `api` tool with action enum (conditional on
    WALKEROS_TOKEN)
  - Add 4 MCP prompts (add-step, setup-mapping, manage-contract,
    use-definitions)
  - Summarize simulate output with per-destination results
  - Standardize responses with mcpResult/mcpError and \_hints for next-step
    guidance

- 5cb84c1: Replace hand-written MCP resources with auto-generated JSON Schemas
  from @walkeros/core. Add walkerOS.json to 5 transformer packages. Variables
  resource remains hand-maintained (runtime interpolation patterns).

### Patch Changes

- 0e5eede: BREAKING: Flow configs now require `"version": 3`. Versions 1 and 2
  are no longer accepted. To migrate, change `"version": 1` or `"version": 2` to
  `"version": 3` in your walkeros.config.json.
- 499e27a: Add sideEffects declarations to all packages for bundler tree-shaking
  support.
- Updated dependencies [2b259b6]
- Updated dependencies [2614014]
- Updated dependencies [6ae0ee3]
- Updated dependencies [ddd6a21]
- Updated dependencies [37299a9]
- Updated dependencies [499e27a]
- Updated dependencies [0e5eede]
- Updated dependencies [d11f574]
- Updated dependencies [d11f574]
- Updated dependencies [1fe337a]
- Updated dependencies [5cb84c1]
- Updated dependencies [23f218a]
- Updated dependencies [67dd7c8]
- Updated dependencies [d5af3cf]
- Updated dependencies [499e27a]
- Updated dependencies [c83d909]
- Updated dependencies [55ce33e]
- Updated dependencies [b6c8fa8]
  - @walkeros/cli@3.0.0
  - @walkeros/core@3.0.0

## 2.1.1

### Patch Changes

- Updated dependencies [fab477d]
  - @walkeros/core@2.1.1
  - @walkeros/cli@2.1.1

## 2.1.0

### Minor Changes

- cb2da05: Add data contracts for centralized event validation and documentation

### Patch Changes

- 3bc32de: Surface mapping field in examples_list and ExampleLookupResult
- Updated dependencies [fed78f0]
- Updated dependencies [7b7e37b]
- Updated dependencies [7fc4cee]
- Updated dependencies [7fc4cee]
- Updated dependencies [cb2da05]
- Updated dependencies [fed78f0]
- Updated dependencies [2bbe8c8]
- Updated dependencies [3eb6416]
- Updated dependencies [5145662]
- Updated dependencies [39780b0]
- Updated dependencies [02a7958]
- Updated dependencies [3bc32de]
- Updated dependencies [dd53425]
- Updated dependencies [66aaf2d]
- Updated dependencies [5145662]
- Updated dependencies [7fc4cee]
- Updated dependencies [1876bb9]
- Updated dependencies [97df0b2]
- Updated dependencies [97df0b2]
- Updated dependencies [97df0b2]
- Updated dependencies [026c412]
- Updated dependencies [7d38d9d]
  - @walkeros/cli@2.1.0
  - @walkeros/core@2.1.0
