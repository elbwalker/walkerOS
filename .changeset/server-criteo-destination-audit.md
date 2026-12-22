---
'@walkeros/server-destination-criteo': patch
---

Remove `country` and `language` from the settings, which no longer exist, map
the user agent as `user_data.user_agent` instead of `useragent`, and map
`mapped_user_id` to the id Criteo's GUM call returns, never to your own user id.

A request Criteo refuses inside its 200 answer now fails the push, and mapped
fields Criteo does not define are left out with an error line. A mapping that
names `ip` or `user_agent` replaces the built-in default even when it resolves
to nothing, so add a fallback to it if you relied on the default. A rule's
`remove` now also holds for `settings.user_data` and that default. Without
`siteType`, the device type is read from each visitor's user agent. The quick
start maps page views and orders and sends only with `marketing` consent.
