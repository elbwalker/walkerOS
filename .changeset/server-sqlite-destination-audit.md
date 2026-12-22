---
'@walkeros/server-destination-sqlite': patch
---

Data you map with `data` is now the row, with its keys as the columns, where it
was ignored. Make sure the table has these columns or drop the mapping: a column
the table lacks fails the push, as does a boolean in a local database, which you
map to 1 or 0.

An event sent twice is stored once in a table whose `event_id` is unique, as
`walkeros setup` now creates it, with the columns the destination writes. For an
older table, remove the duplicates and create a unique index on `event_id`;
until then a warning says that repeats are stored again. `walkeros setup`
refuses an in-memory database, and a rule's `remove` now applies.
