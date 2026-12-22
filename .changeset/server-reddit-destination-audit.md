---
'@walkeros/server-destination-reddit': patch
---

Map personal data under `user` and business data under `event_metadata`: a key
beside them that Reddit does not define, such as `email`, is now left out with
an error line, where it was sent unhashed.

Map `opt_out` as `true` or `false` and `data_processing_options` as an object
with a list of `modes`: any other value now fails the push. Map phone numbers
with their country code, since one that starts with a single 0 is now left out,
as are user keys Reddit does not define, each named in an error line. A rule's
`remove` now also holds for `settings.user_data` and the built-in client IP.

A mapping that names `ip_address` or `user_agent` replaces the built-in default
even when it resolves to nothing, so add a fallback to it if you relied on the
default. The quick start maps eight events to Reddit's own names and sends only
with `marketing` consent.
