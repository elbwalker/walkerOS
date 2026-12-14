---
'@walkeros/web-destination-hotjar': patch
---

A page runs one Hotjar site, so a second Hotjar destination with another
`siteId`, version or options now fails with a `config` error. Before, its events
went to the first destination's site.
