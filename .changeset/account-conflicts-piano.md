---
'@walkeros/web-destination-piano': patch
---

Each event now carries its destination's `site` and `collectDomain`, so two
Piano destinations on one page send to their own sites. As the page runs one
Piano setup, a second destination with other `options` fails with a `config`
error.
