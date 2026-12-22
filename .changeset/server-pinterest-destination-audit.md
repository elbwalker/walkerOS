---
'@walkeros/server-destination-pinterest': patch
---

Map personal data under `user_data` and business data under `custom_data`: a key
beside them that Pinterest does not define, such as `email`, is now left out
with an error line, where it was sent unhashed. Map `opt_out` as `true` or
`false`, since any other value fails the push. A mapped `event_source_url` is
sent instead of the page URL.

Map phone numbers with their country code, since one that starts with a single 0
is now left out, as are user data keys Pinterest does not define, each named in
an error line. A mapping that names `client_ip_address` or `client_user_agent`
replaces the built-in default even when it resolves to nothing, so add a
fallback to it if you relied on the default.

Emails, names and addresses are now brought into the form Pinterest documents
before they are hashed, so values that differ only in case or spaces match. A
field a rule removes stays out also when `settings.user_data`, the destination's
own data or the built-in client IP supplies it. The quick start maps page views
and orders and sends only with `marketing` consent.
