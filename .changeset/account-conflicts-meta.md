---
'@walkeros/web-destination-meta': patch
---

Each event now goes only to the destination's own pixel, through `trackSingle`
or `trackSingleCustom` with `pixelId`. Before, every pixel on the page received
it, a pixel the page set up itself included.
