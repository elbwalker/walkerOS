---
'@walkeros/web-destination-piwikpro': patch
---

With `loadScript`, a second Piwik PRO destination with another `url` or `appId`
now fails with a `config` error, because `_paq` drives one tracker per page. A
Matomo destination with `loadScript` beside it fails the same way, as both use
`_paq`.
