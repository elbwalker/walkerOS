---
'@walkeros/web-destination-heap': patch
---

With `loadScript`, a second Heap destination with another `appId` or other Heap
config now fails with a `config` error instead of sending its events to the
first destination's environment.
