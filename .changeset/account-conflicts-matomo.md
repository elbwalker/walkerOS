---
'@walkeros/web-destination-matomo': patch
---

With `loadScript`, a second Matomo destination with another `url`, `siteId` or
tracker setup now fails with a `config` error, because `_paq` drives one tracker
per page; before, it reconfigured the first destination's tracker. A Piwik PRO
destination with `loadScript` beside it fails the same way, as both use `_paq`.
