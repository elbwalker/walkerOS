---
'@walkeros/web-destination-plausible': patch
---

With `loadScript`, the destination now loads the Plausible script that sends
revenue, which the former one dropped. If your content security policy lists the
script by its full address, allow
`https://plausible.io/js/script.manual.revenue.js`.

Every event names the page it happened on, the new `api` setting sends through
your own proxy, and a warning names data Plausible will not keep. The quick
start counts page views and sends only with `analytics` consent.
