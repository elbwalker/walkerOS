# @walkeros/walker.js

## 4.11.0

## 4.10.1

## 4.10.0

## 4.9.0

## 4.8.2

## 4.8.1

### Patch Changes

- 1062e99: walker.js and every web bundle the CLI builds now carry the Tag Mode
  loader, `moin()` from `@walkeros/core`. It stays idle unless the walkerOS app
  opens your page for Tag Mode (`?elbMoin`), then loads the Tag Mode script from
  `cdn.walkeros.io`. Without that host in your CSP's `script-src`, it loads
  nothing (a `'strict-dynamic'` policy admits it through walker.js's nonce).

## 4.8.0

## 4.7.2

### Patch Changes

- ff23953: Quoted action parameters that contain a semicolon, like `add('x;y')`,
  parse as one parameter again. An apostrophe inside a word, like `Men's` or
  `l'été`, stays part of the value.

## 4.7.1

### Patch Changes

- 91e9aeb: Attribute values now support backslash escapes: `\'`, `\;` and `\\`
  keep a quote, semicolon or backslash in the value, so `name:Men\'s shirt`
  works and tagger output is read back as passed. The tagger no longer escapes
  colons in values. A single backslash in existing markup now escapes the next
  character, so write `\\` for a literal backslash.
- bd511d0: Every dataLayer push now carries `globals`, also when it is empty.
  With `_clear: true`, GTM no longer keeps the previous page's globals after a
  single-page app route change to a page without `data-elbglobals`.

## 4.7.0

### Minor Changes

- c9ea71f: walker.js is now one ready-made file: one script tag from
  static.walkeros.io pushes every data-elb event to window.dataLayer for GTM.
  Route changes send page views, so remove route-change walker run calls.
  Configuration is gone (elbConfig, data-elbconfig, createWalkerjs, the
  dataLayer source, ES5 build); to keep a configured setup, pin
  @walkeros/walker.js@4.6.1 instead of @latest.

## 4.6.1

### Patch Changes

- @walkeros/collector@4.6.1
- @walkeros/core@4.6.1
- @walkeros/web-core@4.6.1
- @walkeros/web-source-browser@4.6.1
- @walkeros/web-source-datalayer@4.6.1
- @walkeros/web-source-session@4.6.1

## 4.6.0

### Patch Changes

- Updated dependencies [8802281]
- Updated dependencies [403ff6c]
  - @walkeros/collector@4.6.0
  - @walkeros/web-source-datalayer@4.6.0
  - @walkeros/web-source-browser@4.6.0
  - @walkeros/web-source-session@4.6.0
  - @walkeros/core@4.6.0
  - @walkeros/web-core@4.6.0

## 4.5.0

### Patch Changes

- Updated dependencies [63845bb]
- Updated dependencies [79cdcb0]
- Updated dependencies [756b571]
  - @walkeros/core@4.5.0
  - @walkeros/collector@4.5.0
  - @walkeros/web-core@4.5.0
  - @walkeros/web-source-browser@4.5.0
  - @walkeros/web-source-datalayer@4.5.0
  - @walkeros/web-source-session@4.5.0

## 4.4.0

### Minor Changes

- becf9a9: The top-level `run` flag now reaches the collector. Setting
  `run: false`, in `window.elbConfig` or inline via
  `data-elbconfig="run:false"`, previously had no effect and the collector
  started anyway. It now holds the collector until you send `walker run`
  yourself.

### Patch Changes

- Updated dependencies [393b942]
- Updated dependencies [6c89afb]
- Updated dependencies [393b942]
- Updated dependencies [35756dd]
- Updated dependencies [e896a7f]
- Updated dependencies [034b1de]
- Updated dependencies [d00e2bd]
- Updated dependencies [87937a8]
  - @walkeros/collector@4.4.0
  - @walkeros/core@4.4.0
  - @walkeros/web-source-browser@4.4.0
  - @walkeros/web-source-datalayer@4.4.0
  - @walkeros/web-source-session@4.4.0
  - @walkeros/web-core@4.4.0

## 4.3.2

### Patch Changes

- @walkeros/collector@4.3.2
- @walkeros/core@4.3.2
- @walkeros/web-core@4.3.2
- @walkeros/web-source-browser@4.3.2
- @walkeros/web-source-datalayer@4.3.2
- @walkeros/web-source-session@4.3.2

## 4.3.1

### Patch Changes

- Updated dependencies [f2030ab]
- Updated dependencies [2d6ab82]
- Updated dependencies [74eacdd]
  - @walkeros/core@4.3.1
  - @walkeros/collector@4.3.1
  - @walkeros/web-core@4.3.1
  - @walkeros/web-source-session@4.3.1
  - @walkeros/web-source-browser@4.3.1
  - @walkeros/web-source-datalayer@4.3.1

## 4.3.0

### Patch Changes

- Updated dependencies [7527c41]
- Updated dependencies [9506e3e]
- Updated dependencies [ebd193f]
- Updated dependencies [e01036e]
- Updated dependencies [83ea3c6]
- Updated dependencies [66a8c33]
- Updated dependencies [e01036e]
- Updated dependencies [e01036e]
- Updated dependencies [98801c9]
- Updated dependencies [f8408fd]
- Updated dependencies [907eed0]
- Updated dependencies [9506e3e]
- Updated dependencies [d28a8ea]
- Updated dependencies [e6613f8]
- Updated dependencies [ebd193f]
  - @walkeros/web-source-browser@4.3.0
  - @walkeros/web-core@4.3.0
  - @walkeros/collector@4.3.0
  - @walkeros/core@4.3.0
  - @walkeros/web-source-session@4.3.0
  - @walkeros/web-source-datalayer@4.3.0

## 4.2.1

### Patch Changes

- Updated dependencies [bd9188d]
- Updated dependencies [d8aebd1]
- Updated dependencies [5cbcd23]
- Updated dependencies [31c6858]
- Updated dependencies [d1b41ca]
- Updated dependencies [ec84331]
- Updated dependencies [0a8a08b]
- Updated dependencies [8afb7cc]
- Updated dependencies [8afb7cc]
  - @walkeros/collector@4.2.1
  - @walkeros/core@4.2.1
  - @walkeros/web-source-session@4.2.1
  - @walkeros/web-source-browser@4.2.1
  - @walkeros/web-source-datalayer@4.2.1
  - @walkeros/web-core@4.2.1

## 4.2.0

### Patch Changes

- Updated dependencies [76d32c1]
- Updated dependencies [5b1a134]
- Updated dependencies [5b1a134]
- Updated dependencies [908d6f0]
- Updated dependencies [654ba38]
- Updated dependencies [c27d3c1]
- Updated dependencies [e8f6909]
- Updated dependencies [b98474f]
- Updated dependencies [f4a9013]
- Updated dependencies [d65bbde]
- Updated dependencies [d65bbde]
- Updated dependencies [e8f6909]
- Updated dependencies [776e5f9]
- Updated dependencies [c27d3c1]
- Updated dependencies [126c0f1]
- Updated dependencies [654ba38]
- Updated dependencies [21ac669]
- Updated dependencies [6a72a32]
- Updated dependencies [3eb2467]
- Updated dependencies [5b1a134]
- Updated dependencies [23d4b86]
- Updated dependencies [18c9469]
  - @walkeros/core@4.2.0
  - @walkeros/collector@4.2.0
  - @walkeros/web-source-browser@4.2.0
  - @walkeros/web-source-datalayer@4.2.0
  - @walkeros/web-core@4.2.0
  - @walkeros/web-source-session@4.2.0

## 4.1.2

### Patch Changes

- Updated dependencies [b506f2c]
  - @walkeros/web-source-browser@4.1.2
  - @walkeros/collector@4.1.2
  - @walkeros/core@4.1.2
  - @walkeros/web-core@4.1.2
  - @walkeros/web-source-datalayer@4.1.2
  - @walkeros/web-source-session@4.1.2

## 4.1.1

### Patch Changes

- Updated dependencies [b0279ee]
- Updated dependencies [b0279ee]
- Updated dependencies [0b7f494]
- Updated dependencies [edd3836]
- Updated dependencies [edd3836]
  - @walkeros/core@4.1.1
  - @walkeros/collector@4.1.1
  - @walkeros/web-core@4.1.1
  - @walkeros/web-source-browser@4.1.1
  - @walkeros/web-source-datalayer@4.1.1
  - @walkeros/web-source-session@4.1.1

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
- Updated dependencies [6cdc362]
- Updated dependencies [e800974]
- Updated dependencies [e800974]
- Updated dependencies [058f7ed]
- Updated dependencies [28a8ac2]
- Updated dependencies [fd6076e]
  - @walkeros/core@4.1.0
  - @walkeros/collector@4.1.0
  - @walkeros/web-source-browser@4.1.0
  - @walkeros/web-source-session@4.1.0
  - @walkeros/web-core@4.1.0
  - @walkeros/web-source-datalayer@4.1.0

## 4.0.2

### Patch Changes

- Updated dependencies [a6a0ea7]
  - @walkeros/core@4.0.2
  - @walkeros/collector@4.0.2
  - @walkeros/web-core@4.0.2
  - @walkeros/web-source-datalayer@4.0.2
  - @walkeros/web-source-session@4.0.2
  - @walkeros/web-source-browser@4.0.2

## 4.0.1

### Patch Changes

- Updated dependencies [cb265eb]
- Updated dependencies [381dfe7]
- Updated dependencies [1524275]
- Updated dependencies [03d7055]
  - @walkeros/collector@4.0.1
  - @walkeros/core@4.0.1
  - @walkeros/web-source-browser@4.0.1
  - @walkeros/web-source-datalayer@4.0.1
  - @walkeros/web-source-session@4.0.1
  - @walkeros/web-core@4.0.1

## 4.0.0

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
  - @walkeros/web-source-browser@4.0.0
  - @walkeros/web-source-datalayer@4.0.0
  - @walkeros/web-source-session@4.0.0
  - @walkeros/web-core@4.0.0

## 3.4.2

### Patch Changes

- @walkeros/collector@3.4.2
- @walkeros/core@3.4.2
- @walkeros/web-core@3.4.2
- @walkeros/web-source-browser@3.4.2
- @walkeros/web-source-datalayer@3.4.2
- @walkeros/web-source-session@3.4.2

## 3.4.1

### Patch Changes

- Updated dependencies [12adf24]
- Updated dependencies [75aa26b]
- Updated dependencies [caea905]
  - @walkeros/core@3.4.1
  - @walkeros/collector@3.4.1
  - @walkeros/web-core@3.4.1
  - @walkeros/web-source-datalayer@3.4.1
  - @walkeros/web-source-session@3.4.1
  - @walkeros/web-source-browser@3.4.1

## 3.4.0

### Patch Changes

- Updated dependencies [74940cc]
- Updated dependencies [724f97e]
- Updated dependencies [525f5d9]
  - @walkeros/core@3.4.0
  - @walkeros/web-source-browser@3.4.0
  - @walkeros/web-source-datalayer@3.4.0
  - @walkeros/web-source-session@3.4.0
  - @walkeros/collector@3.4.0
  - @walkeros/web-core@3.4.0

## 3.3.1

### Patch Changes

- Updated dependencies [b10144a]
- Updated dependencies [206185a]
- Updated dependencies [50e5d09]
- Updated dependencies [32ff626]
  - @walkeros/collector@3.3.1
  - @walkeros/web-source-browser@3.3.1
  - @walkeros/web-source-datalayer@3.3.1
  - @walkeros/web-source-session@3.3.1
  - @walkeros/core@3.3.1
  - @walkeros/web-core@3.3.1

## 3.3.0

### Patch Changes

- Updated dependencies [2849acb]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
  - @walkeros/core@3.3.0
  - @walkeros/web-source-session@3.3.0
  - @walkeros/collector@3.3.0
  - @walkeros/web-core@3.3.0
  - @walkeros/web-source-datalayer@3.3.0
  - @walkeros/web-source-browser@3.3.0

## 3.2.0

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
  - @walkeros/web-core@3.2.0
  - @walkeros/web-source-browser@3.2.0
  - @walkeros/web-source-session@3.2.0
  - @walkeros/web-source-datalayer@3.2.0

## 3.1.1

### Patch Changes

- @walkeros/core@3.1.1
- @walkeros/collector@3.1.1
- @walkeros/web-core@3.1.1
- @walkeros/web-source-browser@3.1.1
- @walkeros/web-source-session@3.1.1
- @walkeros/web-source-datalayer@3.1.1

## 3.1.0

### Patch Changes

- Updated dependencies [a9149e4]
- Updated dependencies [956c337]
- Updated dependencies [ff58828]
- Updated dependencies [ff58828]
- Updated dependencies [dfc6738]
- Updated dependencies [966342b]
- Updated dependencies [bee8ba7]
- Updated dependencies [966342b]
- Updated dependencies [df990d4]
  - @walkeros/web-source-browser@3.1.0
  - @walkeros/collector@3.1.0
  - @walkeros/web-source-datalayer@3.1.0
  - @walkeros/web-source-session@3.1.0
  - @walkeros/web-core@3.1.0
  - @walkeros/core@3.1.0

## 3.0.2

### Patch Changes

- @walkeros/core@3.0.2
- @walkeros/collector@3.0.2
- @walkeros/web-core@3.0.2
- @walkeros/web-source-browser@3.0.2
- @walkeros/web-source-session@3.0.2
- @walkeros/web-source-datalayer@3.0.2

## 3.0.1

### Patch Changes

- @walkeros/core@3.0.1
- @walkeros/collector@3.0.1
- @walkeros/web-core@3.0.1
- @walkeros/web-source-browser@3.0.1
- @walkeros/web-source-session@3.0.1
- @walkeros/web-source-datalayer@3.0.1

## 3.0.0

### Patch Changes

- 499e27a: Add sideEffects declarations to all packages for bundler tree-shaking
  support.
- Updated dependencies [2b259b6]
- Updated dependencies [2614014]
- Updated dependencies [6ae0ee3]
- Updated dependencies [37299a9]
- Updated dependencies [499e27a]
- Updated dependencies [499e27a]
- Updated dependencies [0e5eede]
- Updated dependencies [d11f574]
- Updated dependencies [d11f574]
- Updated dependencies [1fe337a]
- Updated dependencies [5cb84c1]
- Updated dependencies [23f218a]
- Updated dependencies [a30095c]
- Updated dependencies [499e27a]
- Updated dependencies [c83d909]
- Updated dependencies [a2aa491]
- Updated dependencies [b6c8fa8]
  - @walkeros/core@3.0.0
  - @walkeros/collector@3.0.0
  - @walkeros/web-source-browser@3.0.0
  - @walkeros/web-core@3.0.0
  - @walkeros/web-source-session@3.0.0
  - @walkeros/web-source-datalayer@3.0.0

## 2.1.1

### Patch Changes

- Updated dependencies [fab477d]
  - @walkeros/core@2.1.1
  - @walkeros/collector@2.1.1
  - @walkeros/web-core@2.1.1
  - @walkeros/web-source-browser@2.1.1
  - @walkeros/web-source-session@2.1.1
  - @walkeros/web-source-datalayer@2.1.1

## 2.1.0

### Patch Changes

- Updated dependencies [7fc4cee]
- Updated dependencies [7fc4cee]
- Updated dependencies [cb2da05]
- Updated dependencies [2bbe8c8]
- Updated dependencies [3eb6416]
- Updated dependencies [02a7958]
- Updated dependencies [60f0a1c]
- Updated dependencies [97df0b2]
- Updated dependencies [97df0b2]
- Updated dependencies [026c412]
- Updated dependencies [7d38d9d]
  - @walkeros/core@2.1.0
  - @walkeros/collector@2.1.0
  - @walkeros/web-source-datalayer@2.1.0
  - @walkeros/web-source-session@2.1.0
  - @walkeros/web-source-browser@2.1.0
  - @walkeros/web-core@2.1.0

## 2.0.1

## 1.0.6

### Patch Changes

- Updated dependencies [e7914fb]
- Updated dependencies [32bfc92]
- Updated dependencies [7b2d750]
  - @walkeros/web-source-browser@1.1.4
  - @walkeros/collector@2.0.0
  - @walkeros/core@1.4.0
  - @walkeros/web-core@2.0.0
  - @walkeros/web-source-datalayer@1.0.6
  - @walkeros/web-source-session@1.1.4

## 1.0.5

### Patch Changes

- Updated dependencies [a4cc1ea]
- Updated dependencies [9599e60]
- Updated dependencies [9599e60]
- Updated dependencies [e9c9faa]
  - @walkeros/core@1.3.0
  - @walkeros/collector@1.2.0
  - @walkeros/web-source-datalayer@1.0.5
  - @walkeros/web-core@1.0.5
  - @walkeros/web-source-session@1.1.3
  - @walkeros/web-source-browser@1.1.3

## 1.0.4

### Patch Changes

- Updated dependencies [7ad6cfb]
  - @walkeros/collector@1.1.2
  - @walkeros/core@1.2.2
  - @walkeros/web-source-browser@1.1.2
  - @walkeros/web-source-datalayer@1.0.4
  - @walkeros/web-core@1.0.4
  - @walkeros/web-source-session@1.1.2

## 1.0.3

### Patch Changes

- Updated dependencies [6256c12]
  - @walkeros/core@1.2.1
  - @walkeros/collector@1.1.1
  - @walkeros/web-core@1.0.3
  - @walkeros/web-source-datalayer@1.0.3
  - @walkeros/web-source-session@1.1.1
  - @walkeros/web-source-browser@1.1.1

## 1.0.2

### Patch Changes

- Updated dependencies [f39d9fb]
- Updated dependencies [888bbdf]
- Updated dependencies [a38d791]
  - @walkeros/collector@1.1.0
  - @walkeros/core@1.2.0
  - @walkeros/web-source-browser@1.1.0
  - @walkeros/web-source-session@1.1.0
  - @walkeros/web-source-datalayer@1.0.2
  - @walkeros/web-core@1.0.2

## 1.0.1

### Patch Changes

- Updated dependencies [b65b773]
- Updated dependencies [20eca6e]
  - @walkeros/collector@1.0.1
  - @walkeros/core@1.1.0
  - @walkeros/web-source-browser@1.0.1
  - @walkeros/web-source-datalayer@1.0.1
  - @walkeros/web-core@1.0.1

## 1.0.0

### Major Changes

- 67c9e1d: Hello World! walkerOS v1.0.0

  Open-source event data collection. Collect event data for digital analytics in
  a unified and privacy-centric way.

### Patch Changes

- Updated dependencies [67c9e1d]
  - @walkeros/collector@1.0.0
  - @walkeros/core@1.0.0
  - @walkeros/web-core@1.0.0
  - @walkeros/web-source-browser@1.0.0
  - @walkeros/web-source-datalayer@1.0.0
