---
'@walkeros/server-destination-snapchat': patch
---

Map `data_processing_options` as a list of texts, since any other value now
fails the push. Map phone numbers with their country code, since one that starts
with a single 0 is now left out, as are user data keys Snapchat does not define,
each named in an error line. A mapping that names `client_ip_address` or
`client_user_agent` replaces the built-in default even when it resolves to
nothing, so add a fallback to it if you relied on the default. A rule's `remove`
now also holds for `settings.user_data` and that default.

Emails, names and addresses are brought into the form Snapchat documents before
they are hashed, mapped event fields such as `event_time` reach Snapchat as such
instead of as custom data, and an event it calls invalid fails the push. The
quick start maps page views and orders and sends only with `marketing` consent.
