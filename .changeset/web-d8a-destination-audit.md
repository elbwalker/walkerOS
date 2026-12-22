---
'@walkeros/web-destination-d8a': patch
---

d8a's own events for site searches, outbound clicks and file downloads are now
off by default. Set `site_search_enabled`, `outbound_clicks_enabled` or
`file_downloads_enabled` to `true` to keep them. d8a now follows only the
consent this destination sends; set `gtagDataLayerName: 'dataLayer'` to follow
the page's own Google consent again.

Each event carries the address of the page it happened on, and a field a rule
removes stays out even when the destination maps it. The quick start sends only
with `analytics` consent.
