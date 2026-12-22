---
'@walkeros/server-destination-linkedin': patch
---

Rename `ruleId` to `id` in a rule's `conversion`, or its events count for the
default conversion. Add a mapping rule for every event you want to send: events
without one are now skipped, since LinkedIn takes no event name and counted each
as the default conversion. Map `currency` beside `value`, which is no longer
sent as USD when it is missing.

A mapping that names `email` replaces the default `user.email` even when it
resolves to nothing, so a consent gate on it holds, and a rule's `remove` now
also holds for that default and `settings.user_data`. An error line names a
`firstName`, `title` or other `userInfo` field mapped without both names. The
quick start maps orders and sends only with `marketing` consent.
