# @walkeros/web-destination-a7s

## 4.11.0

### Patch Changes

- 2020594: New A7s Analytics (A7s.ai) web destination. It loads the A7s privacy
  script for a site key, with optional first-party proxy and URL privacy
  attributes, and sends custom events and revenue with the data you map; the
  quick start leaves page views to the A7s script, which counts them itself.
- edf54f1: A second A7s destination with `loadScript` fails with a `config`
  error when its site key, script options or `scriptUrl` differ from the first,
  so its events never reach the first destination's site.
- Updated dependencies [edf54f1]
- Updated dependencies [a2a4208]
- Updated dependencies [a6950ee]
  - @walkeros/web-core@4.11.0
  - @walkeros/core@4.11.0
