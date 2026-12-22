---
'@walkeros/server-destination-rudderstack': patch
---

The anonymous id now comes from `user.device`, then `user.session`: set
`anonymousId: 'user.session'` to keep the old ids. Check `integrations` before
you update, since it had no effect and is now sent with every call.

RudderStack's SDK no longer prints to the console, where it could show whole
events, unless you set `logLevel`. Every visitor gets their own `identify` and
`group` calls, also when several share the same traits, and the new `context`
mapping adds fields such as the IP or user agent. The quick start sends only
with `analytics` consent.
