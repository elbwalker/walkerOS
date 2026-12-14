---
'@walkeros/web-destination-clarity': patch
---

A page runs one Clarity project, so a second Clarity destination with another
`apiKey` now fails with a `config` error. Before, its events went to the first
destination's project.
