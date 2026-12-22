---
'@walkeros/server-destination-gravity': patch
---

Map `opt_out` as `true` or `false`: an event with `true` is not sent, and any
other value now fails the push. Map phone numbers with their country code, since
one that starts with a single 0 is now left out, as are user data keys Gravity
does not define, each named in an error line.

A mapping that names the client IP or user agent replaces the built-in default
even when it resolves to nothing, so add a fallback to it if you relied on the
default, and a rule's `remove` now also holds for that default. A warning at
start says when `test_event_code` keeps events from being stored. The quick
start maps orders and sends only with `marketing` consent.
