---
'@walkeros/server-destination-file': patch
---

Set `basePath` if you map `filename`: the start now fails without it, because a
name taken from an event could reach any file, the flow's own included. Use a
folder outside the flow's folder; an event whose name leads out of it fails.
Remove `fields` from a `jsonl` file, where they had no effect and now fail the
start.

Every format now writes the data you map instead of always the whole event, and
a rule's `remove` applies. Tabs, line breaks and backslashes in a TSV cell are
escaped, so one event stays one row.
