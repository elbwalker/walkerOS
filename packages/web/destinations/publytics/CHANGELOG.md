# @walkeros/web-destination-publytics

## 4.11.0

### Patch Changes

- edf54f1: A second Publytics destination with `loadScript` fails with a
  `config` error unless its `domain` lists the same site IDs in the same order,
  so its events never reach the first destination's sites.
- bd33bff: New Publytics web destination for cookieless analytics. It loads the
  Publytics script for one or more site IDs and sends page views and custom
  events with custom dimensions; a `page view` counts as a Publytics pageview
  with no mapping needed.
- Updated dependencies [edf54f1]
- Updated dependencies [a2a4208]
- Updated dependencies [a6950ee]
  - @walkeros/web-core@4.11.0
  - @walkeros/core@4.11.0
