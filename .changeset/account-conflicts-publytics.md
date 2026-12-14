---
'@walkeros/web-destination-publytics': patch
---

A second Publytics destination with `loadScript` fails with a `config` error
unless its `domain` lists the same site IDs in the same order, so its events
never reach the first destination's sites.
