---
'@walkeros/web-destination-plausible': patch
---

`domain` takes several domains separated by commas (like
`example.com,example.org`), so one script reports to several Plausible
dashboards. A second Plausible destination with `loadScript` and another domain
now fails with a `config` error instead of sending its events to the first
destination's site.
