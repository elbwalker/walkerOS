---
'@walkeros/server-destination-tiktok': patch
---

Rename your own product fields called `event_time`, `event_id`, `page`,
`limited_data_use` or `ad`: mapped data under these names now goes to TikTok's
event fields instead of `properties`. A `limited_data_use` that is not `true` or
`false` fails the push, and an error line says when `true` cannot apply because
the event has no IP. Map phone numbers with their country code, since one that
starts with a single 0 is now left out, as are user keys TikTok does not define,
each named in an error line.

A mapping that names `ip` or `user_agent` replaces the built-in default even
when it resolves to nothing, so add a fallback to it if you relied on the
default. A rule's `remove` now also holds for `settings.user_data` and that
default. The quick start sends orders only, with `marketing` consent.
