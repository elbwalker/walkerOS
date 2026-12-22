---
'@walkeros/web-destination-mixpanel': patch
---

Revoking consent no longer deletes the person's profile at Mixpanel, it only
stops sending. Set `deleteOnRevoke: true` to keep deleting it.

A visitor who agreed is opted in once instead of on every page, which saves one
`$opt_in` event each time. With `batch_requests: false`, an event Mixpanel
refuses is reported in an error line. The quick start sends only with
`analytics` consent.

Once the user id in `settings.identify` is gone, because its consent was
withdrawn or the person logged out, later events belong to a new anonymous
visitor instead of the last person. If your logout loads a new page, keep a rule
with `reset: true` for it. A numeric user id is sent as text, where it was
dropped.
