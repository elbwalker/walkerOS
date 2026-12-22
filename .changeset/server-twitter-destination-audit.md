---
'@walkeros/server-destination-twitter': patch
---

Add a mapping rule for every event you want to send: events without one are now
skipped, since X takes no event name and counted each as the default conversion.
Map phone numbers with their country code, since one that starts with a single 0
is now left out. A mapping that names `email`, `phone`, `ip_address` or
`user_agent` replaces the built-in default even when it resolves to nothing, so
a consent gate on it holds, and a rule's `remove` now also holds for these
defaults and `settings.user_data`.

A rule's `currency` now reaches X, mapped data can fill X's own conversion
fields such as `contents`, and a conversion X answers without processing it
fails the push. The quick start maps orders and sends only with `marketing`
consent.
