---
'@walkeros/server-destination-segment': patch
---

The anonymous id now comes from `user.device`, then `user.session`: set
`anonymousId: 'user.session'` to keep the old ids. Check `integrations` before
you update, since it had no effect and is now sent with every call.

With `consent` configured, every mapped category is sent, as `false` where the
visitor did not agree. Every visitor gets their own `identify` and `group`
calls, also when several share the same traits, and the new `context` mapping
adds fields such as the IP or user agent. The quick start sends only with
`analytics` consent.
