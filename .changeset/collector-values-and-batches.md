---
'@walkeros/core': patch
'@walkeros/collector': patch
'@walkeros/runner': patch
'@walkeros/web-source-datalayer': patch
---

An event with a value it cannot hold, such as a BigInt or an object that leads
back to itself, is delivered without that value instead of being refused. The
data layer source delivered such an object without the link; it now leaves it
out whole, so push the values you need from it. A value that JSON could write
until now, such as a `BigInt` with a `toJSON` of your own or `window.location`,
is left out too: push it as text. An unusable field, such as `timestamp`,
`trigger` or `data`, is corrected, with a warning in the log, so one bad text
field no longer costs a whole BigQuery batch. A `Date` now arrives as its
timestamp in milliseconds, so adapt a mapping or a table that expects a date or
its ISO text.

A destination that waits for `require`, or is added later, keeps the user values
an event was pushed with, also when the consent for them was withdrawn since. A
value the event did not have, such as the `id` of a later login, is still added
on delivery, unless it had been removed before (`id: undefined`).

`walker flush` and a shutdown also wait for batches already on their way, and a
batch without an answer when the shutdown ends counts as failed instead of
missing from every count. Its log line reads `Push batch failed`, no longer
`batch flush failed`: adapt an alert that looks for the old text. A shutdown
still ends within 8 seconds, but sources, pushes and batches now share the first
6.5 and a destination's `destroy` has until 7: lower a `config.timeout` or
`shutdownTimeoutMs` that you set to fit 8. The runner names the destinations
that lost events even when an open request keeps it from closing. `walker.js`
grows by 1,092 bytes (gzip).
