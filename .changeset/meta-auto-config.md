---
'@walkeros/web-destination-meta': patch
---

New `autoConfig` setting for the Meta Pixel destination: `false` switches off
Meta's automatic configuration, so the pixel no longer sends button clicks and
page metadata on its own. Unset, the destination keeps Meta's default.
