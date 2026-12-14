---
'@walkeros/web-destination-a7s': patch
---

A second A7s destination with `loadScript` fails with a `config` error when its
site key, script options or `scriptUrl` differ from the first, so its events
never reach the first destination's site.
