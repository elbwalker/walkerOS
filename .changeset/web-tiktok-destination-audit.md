---
'@walkeros/web-destination-tiktok': patch
---

Page views now go out as TikTok's own Pageview instead of a custom event: set
`name: 'page view'` on the rule to keep the old event. Remove `auto_config`,
which TikTok does not read, since automatic matching is switched in its Events
Manager.

A consent revocation now holds the pixel's reports until a new grant, and
`deleteOnRevoke: true` also deletes the visitor's earlier website data at
TikTok. The destination starts on a page without TikTok's base code, and beside
it no longer loads the pixel twice. The quick start sends only with `marketing`
consent.
