---
'@walkeros/server-destination-clickhouse': patch
---

Move ClickHouse settings from the query of `settings.url` to
`settings.clickhouseSettings` if you use `signed`: a signed insert ignored that
query and now fails the start with it. A `url` that is not http or https fails
the start as well.

A signed insert answered with 429 or a server error can now be retried, and an
answer that carries a ClickHouse error counts as failed even with status 200. A
data mapping that resolves to nothing writes no row instead of the whole event,
a rule's `remove` also strips an event written without mapped data, and a
warning names mapped keys without a value, which ClickHouse fills with column
defaults.
