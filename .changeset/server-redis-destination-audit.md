---
'@walkeros/server-destination-redis': patch
---

Check `redis.options` if you also set a `url`: the options were ignored beside
it and now apply, among them `db`, `keyPrefix`, `port`, `path`, `sentinels`,
`username`, `password` and `tls`. Remove the ones you do not want.

A command now ends within `config.timeout` and no longer waits in a queue while
Redis is down, so a push that failed is not written later, unless your own
`redis.options` say otherwise. A refused login or permission counts as final and
is not retried. The stream gets the data you map instead of always the whole
event, and a rule's `remove` applies. With Redis 8.6 or newer, set `producerId`
to store an event that is sent twice only once.
