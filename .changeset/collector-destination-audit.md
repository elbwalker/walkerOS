---
'@walkeros/collector': patch
---

Revoking consent now also reaches events that wait in a batch: when the batch is
sent, an event the current consent no longer covers is left out. An event that
came with its own consent still goes out by that consent.

The conformance test kit no longer takes `pending`. Remove it from your
`conformance()` calls and fix the problems it listed, since every problem now
fails the run.
