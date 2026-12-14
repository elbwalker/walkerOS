---
'@walkeros/web-destination-tiktok': patch
---

Each event and identify now goes only to the destination's own pixel, through
`ttq.instance(apiKey)`. Before, every TikTok pixel on the page received it, a
pixel the page set up itself included.
