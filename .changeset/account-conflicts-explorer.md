---
'@walkeros/explorer': patch
---

The destination mapping demo now shows each destination's per-account call:
Meta's `fbq('trackSingle', pixelId, …)`, TikTok's `ttq.instance(pixelId).track`
and Amplitude's own client, as the destinations send them.
