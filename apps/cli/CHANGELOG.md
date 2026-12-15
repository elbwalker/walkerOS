# walkeros

## 4.11.0

### Patch Changes

- Updated dependencies [1c05d55]
- Updated dependencies [275f454]
  - @walkeros/cli@4.11.0

## 4.10.1

### Patch Changes

- Updated dependencies [b379c81]
- Updated dependencies [c65a5bd]
- Updated dependencies [c65a5bd]
- Updated dependencies [b379c81]
  - @walkeros/cli@4.10.1

## 4.10.0

### Patch Changes

- Updated dependencies [3a4d76a]
- Updated dependencies [61030f8]
- Updated dependencies [3a4d76a]
- Updated dependencies [3a4d76a]
- Updated dependencies [61030f8]
- Updated dependencies [61030f8]
- Updated dependencies [4938120]
- Updated dependencies [777c48d]
- Updated dependencies [6d59900]
- Updated dependencies [ffd9795]
- Updated dependencies [425c9b0]
- Updated dependencies [f1745d7]
  - @walkeros/cli@4.10.0

## 4.9.0

### Patch Changes

- Updated dependencies [1306d8a]
- Updated dependencies [34fd225]
- Updated dependencies [5313635]
- Updated dependencies [5313635]
- Updated dependencies [ebe013e]
- Updated dependencies [1fb57b0]
- Updated dependencies [125bbea]
- Updated dependencies [1306d8a]
- Updated dependencies [5313635]
  - @walkeros/cli@4.9.0

## 4.8.2

### Patch Changes

- Updated dependencies [2374f54]
- Updated dependencies [2374f54]
- Updated dependencies [dbb558d]
- Updated dependencies [964590a]
  - @walkeros/cli@4.8.2

## 4.8.1

### Patch Changes

- Updated dependencies [3fe7668]
- Updated dependencies [c2c0937]
- Updated dependencies [1062e99]
  - @walkeros/cli@4.8.1

## 4.8.0

### Patch Changes

- Updated dependencies [5593d7b]
- Updated dependencies [5593d7b]
  - @walkeros/cli@4.8.0

## 4.7.2

### Patch Changes

- Updated dependencies [98398fe]
- Updated dependencies [98398fe]
- Updated dependencies [ff23953]
- Updated dependencies [ff23953]
- Updated dependencies [98398fe]
  - @walkeros/cli@4.7.2

## 4.7.1

### Patch Changes

- Updated dependencies [91e9aeb]
- Updated dependencies [0635330]
- Updated dependencies [bd511d0]
  - @walkeros/cli@4.7.1

## 4.7.0

### Patch Changes

- Updated dependencies [786a860]
- Updated dependencies [74821ed]
- Updated dependencies [06b498a]
- Updated dependencies [64b06de]
- Updated dependencies [64b06de]
- Updated dependencies [74821ed]
- Updated dependencies [5a210e1]
- Updated dependencies [74821ed]
- Updated dependencies [b1e5aa5]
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

## 4.6.1

### Patch Changes

- @walkeros/cli@4.6.1

## 4.6.0

### Patch Changes

- Updated dependencies [8802281]
- Updated dependencies [fd5949e]
- Updated dependencies [403ff6c]
- Updated dependencies [23e9034]
  - @walkeros/cli@4.6.0

## 4.5.0

### Patch Changes

- Updated dependencies [3571ca1]
- Updated dependencies [f7536a6]
- Updated dependencies [5977896]
  - @walkeros/cli@4.5.0

## 4.4.0

### Patch Changes

- @walkeros/cli@4.4.0

## 4.3.2

### Patch Changes

- Updated dependencies [a32ac49]
  - @walkeros/cli@4.3.2

## 4.3.1

### Patch Changes

- Updated dependencies [f2030ab]
- Updated dependencies [2d6ab82]
- Updated dependencies [747e42f]
  - @walkeros/cli@4.3.1

## 4.3.0

### Patch Changes

- Updated dependencies [07f0255]
- Updated dependencies [e01036e]
- Updated dependencies [e01036e]
- Updated dependencies [1559e17]
- Updated dependencies [06c93b4]
- Updated dependencies [98801c9]
- Updated dependencies [f8408fd]
- Updated dependencies [907eed0]
- Updated dependencies [9506e3e]
  - @walkeros/cli@4.3.0

## 4.2.1

### Patch Changes

- Updated dependencies [b03bfce]
- Updated dependencies [ec84331]
- Updated dependencies [4809699]
- Updated dependencies [5cbcd23]
- Updated dependencies [5cbcd23]
- Updated dependencies [8afb7cc]
  - @walkeros/cli@4.2.1

## 4.2.0

### Patch Changes

- Updated dependencies [e8f6909]
- Updated dependencies [654ba38]
- Updated dependencies [5b1a134]
- Updated dependencies [b98474f]
- Updated dependencies [59aa9e1]
- Updated dependencies [e8f6909]
- Updated dependencies [d39a6a1]
- Updated dependencies [9d066cc]
- Updated dependencies [6a72a32]
- Updated dependencies [9d066cc]
- Updated dependencies [654ba38]
- Updated dependencies [e8f6909]
- Updated dependencies [6a72a32]
- Updated dependencies [e2a60ae]
- Updated dependencies [23d4b86]
  - @walkeros/cli@4.2.0

## 4.1.2

### Patch Changes

- @walkeros/cli@4.1.2

## 4.1.1

### Patch Changes

- Updated dependencies [c1a4188]
- Updated dependencies [b0279ee]
- Updated dependencies [ddcd56e]
- Updated dependencies [0b7f494]
  - @walkeros/cli@4.1.1

## 4.1.0

### Patch Changes

- Updated dependencies [1a8f2d7]
- Updated dependencies [b276173]
- Updated dependencies [dd9f5ad]
- Updated dependencies [adeebea]
  - @walkeros/cli@4.1.0

## 4.0.2

### Patch Changes

- Updated dependencies [a6a0ea7]
  - @walkeros/cli@4.0.2

## 4.0.1

### Patch Changes

- Updated dependencies [abfb0bb]
- Updated dependencies [ed304b4]
- Updated dependencies [e4b6cf4]
- Updated dependencies [381dfe7]
- Updated dependencies [03d7055]
  - @walkeros/cli@4.0.1

## 4.0.0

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

- Updated dependencies [0ffb1d3]
- Updated dependencies [ca237ef]
- Updated dependencies [6422b9b]
- Updated dependencies [78b651a]
- Updated dependencies [6422b9b]
- Updated dependencies [93ea9c4]
- Updated dependencies [942a7fe]
- Updated dependencies [cfc7469]
- Updated dependencies [8e06b1f]
- Updated dependencies [1ef33d9]
  - @walkeros/cli@4.0.0

## 3.4.2

### Patch Changes

- Updated dependencies [2d25eda]
- Updated dependencies [cb4c069]
  - @walkeros/cli@3.4.2

## 3.4.1

### Patch Changes

- Updated dependencies [caea905]
- Updated dependencies [caea905]
  - @walkeros/cli@3.4.1

## 3.4.0

### Patch Changes

- Updated dependencies [1a0f8f2]
- Updated dependencies [9f97bdd]
  - @walkeros/cli@3.4.0

## 3.3.1

### Patch Changes

- Updated dependencies [62f6a38]
  - @walkeros/cli@3.3.1

## 3.3.0

### Patch Changes

- Updated dependencies [2849acb]
- Updated dependencies [ae02457]
- Updated dependencies [08c365a]
- Updated dependencies [08c365a]
  - @walkeros/cli@3.3.0

## 2.0.1

### Patch Changes

- Updated dependencies [2b259b6]
- Updated dependencies [6ae0ee3]
- Updated dependencies [ddd6a21]
- Updated dependencies [d11f574]
- Updated dependencies [5cb84c1]
- Updated dependencies [23f218a]
- Updated dependencies [67dd7c8]
- Updated dependencies [d5af3cf]
- Updated dependencies [499e27a]
- Updated dependencies [55ce33e]
- Updated dependencies [b6c8fa8]
  - @walkeros/cli@3.0.0

## 1.0.9

### Patch Changes

- Updated dependencies [a2f27d4]
- Updated dependencies [1ae6972]
- Updated dependencies [7b2d750]
  - @walkeros/cli@2.0.0

## 1.0.8

### Patch Changes

- Updated dependencies [087eb2d]
- Updated dependencies [087eb2d]
  - @walkeros/cli@1.3.0

## 1.0.7

### Patch Changes

- Updated dependencies [cc68f50]
  - @walkeros/cli@1.2.0

## 1.0.6

### Patch Changes

- Updated dependencies [6fcfaf5]
  - @walkeros/cli@1.1.3

## 1.0.5

### Patch Changes

- @walkeros/cli@1.1.2

## 1.0.4

### Patch Changes

- Updated dependencies [6256c12]
  - @walkeros/cli@1.1.1

## 1.0.3

### Patch Changes

- Updated dependencies [888bbdf]
- Updated dependencies [fdf6e7b]
  - @walkeros/cli@1.1.0

## 1.0.2

### Patch Changes

- Updated dependencies [2709933]
- Updated dependencies [04469bb]
- Updated dependencies [544a79e]
- Updated dependencies [4da2ef3]
- Updated dependencies [2f82a2e]
  - @walkeros/cli@1.0.2

## 1.0.1

### Patch Changes

- Updated dependencies [eb878df]
  - @walkeros/cli@1.0.1

## 1.0.0

### Major Changes

- 67c9e1d: Hello World! walkerOS v1.0.0

  Open-source event data collection. Collect event data for digital analytics in
  a unified and privacy-centric way.

### Patch Changes

- Updated dependencies [67c9e1d]
  - @walkeros/cli@1.0.0
