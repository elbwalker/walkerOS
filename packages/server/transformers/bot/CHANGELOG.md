# @walkeros/server-transformer-bot

## 4.11.0

### Patch Changes

- Updated dependencies [a6950ee]
  - @walkeros/core@4.11.0

## 4.10.1

### Patch Changes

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

- 1306d8a: Step examples carry event timestamps in milliseconds, as the walkerOS
  event model defines them, instead of seconds that read as a date in
  January 1970. Where an example's output repeats the timestamp, such as
  `event_timestamp` in the gtag include example or the event a transformer
  example returns, the output shows the same value.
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

- 403ff6c: Bot detection now names nine more uptime and synthetic monitoring
  services, including Uptrends, Site24x7, Datadog Synthetics, New Relic
  Synthetics and Better Stack. Their requests report as `monitor` with the
  product name instead of generic automation, and several that previously passed
  as human traffic are now flagged.
  - @walkeros/core@4.6.0

## 4.5.0

### Minor Changes

- 71d83a3: `settings.context` now accepts any `Mapping.Value`, not just the enum
  literals, and resolves it per request against `{ event, ingest }`, so one
  instance serves every transport:
  `[{ "key": "ingest.transport" }, { "value": "beacon" }]` reads the sender's
  annotation and pins `beacon` without it. The widening introduces no
  silent-degradation path: a result outside the vocabulary falls back to `auto`
  and reports `context_undetermined`, and a bare string that is neither a
  literal nor a dot path is rejected by the schema.

### Patch Changes

- 7dc6cb1: Bot detection now scores all sixteen request signals instead of the
  user agent alone, and emits one `botScore` with a `botCategory`, `botProduct`
  and reason codes. This replaces the old output: `agentScore` is removed, score
  values changed, and `settings.output` takes `string | false`. New settings:
  `context` and `suspiciousAt`.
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

- f69e5f6: New server-side bot and AI-agent detection transformer. Annotates
  events with `user.botScore`, `user.agentScore`, and optionally
  `user.agentProduct` (the matched user-agent, e.g. `'ChatGPT-User'`). It wraps
  `isbot` and a curated AI-agent UA map. Annotate-only — events are never
  dropped; destinations filter via mapping.
- Updated dependencies [b0279ee]
- Updated dependencies [b0279ee]
- Updated dependencies [0b7f494]
  - @walkeros/core@4.1.1
