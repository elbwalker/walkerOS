---
'@walkeros/web-destination-pinterest': patch
---

A page runs one Pinterest tag, so a second Pinterest destination with another
`apiKey` (tag ID) now fails with a `config` error. Before, both destinations'
events went to the tag loaded last.
