---
'@walkeros/core': patch
'@walkeros/collector': patch
'@walkeros/cli': patch
'@walkeros/transformer-validate': patch
---

Adds event shapes (names, key paths, value types and counts, no values):
`observe.usage.shape` and, for browsers, `observe.shape` report them, both off
unless the flow names them. The new command `walkeros inventory` compares
captured events with the flow's contract. As a page is left, a destination's
batch now starts before the reporter's rows, so a browser that is short of room
drops rows, never events. `walkeros validate` also checks contracts of a
validate step whose package names a version.
