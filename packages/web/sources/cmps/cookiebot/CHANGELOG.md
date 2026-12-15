# @walkeros/web-source-cmp-cookiebot

## 4.11.0

### Patch Changes

- Updated dependencies [edf54f1]
- Updated dependencies [a6950ee]
  - @walkeros/collector@4.11.0
  - @walkeros/core@4.11.0

## 4.10.1

### Patch Changes

- Updated dependencies [6c1fe92]
- Updated dependencies [b379c81]
- Updated dependencies [b379c81]
  - @walkeros/core@4.10.1
  - @walkeros/collector@4.10.1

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
  - @walkeros/collector@4.10.0

## 4.9.0

### Patch Changes

- 29d2218: New Cookiebot consent source. It reads the visitor's choice from
  `window.Cookiebot` and Cookiebot's accept and decline events, and maps
  `preferences`, `statistics` and `marketing` to `functional`, `analytics` and
  `marketing`. Strictly necessary cookies are reported as `necessary` and grant
  no consent group. Implied consent is skipped unless `explicitOnly` is `false`,
  so by default a visitor Cookiebot never asks sends no consent.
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
