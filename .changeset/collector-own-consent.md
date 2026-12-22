---
'@walkeros/collector': patch
---

An event pushed without its own consent is judged by the collector's consent: it
waits while consent is missing and is released when a later `walker consent`
grants it.

An event that arrives with its own consent is judged by that consent from then
on, so a later `walker consent` for another user does not release it and a
denial from its producer stays denied.
