---
'@walkeros/server-destination-gcp': patch
---

Pub/Sub: map attributes and ordering keys to single values, since a list or an
object now fails the push instead of being turned into text no subscription
filter matches. An `apiEndpoint` that is neither local nor private is now
reached over TLS, so for an emulator under a Docker service name set the
environment variable `PUBSUB_EMULATOR_HOST` instead.

BigQuery: a mapped number in a TIMESTAMP column is now read as milliseconds,
like the event's own `timestamp`, where it was stored as a date in January 1970;
microseconds are still taken as they are. When BigQuery refuses one row, all
rows of that request now count as failed, since it stored none of them, and the
error names the refused row. In both, a data mapping that resolves to nothing
writes nothing, and a rule's `remove` also strips an event written without
mapped data.
