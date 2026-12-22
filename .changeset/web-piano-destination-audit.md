---
'@walkeros/web-destination-piano': patch
---

With `loadScript`, `options` such as `privacyDefaultMode` now reach Piano's SDK
when it starts, so privacy settings hold from the first request. Without
`loadScript`, set them in `window._pac` before your own script loads, as an
error line now says. The quick start sends page views under Piano's own event
name, and only with `analytics` consent.
