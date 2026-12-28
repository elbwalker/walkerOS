---
'@walkeros/server-destination-clickhouse': patch
---

A batch of more than 8 MB goes out as several inserts, so an insert the server
refuses costs its own events and no longer the whole batch. An insert refused
because the server is out of memory (code 241) is retried instead of being lost
at the first failure.

A batch that fails in part logs `Push batch partial failure`: add that text to
an alert that looks for `Push batch failed`.
