---
'@walkeros/transformer-validate': patch
---

The cache of compiled contract schemas is bounded at 1,000 schemas and an
estimated 8 MiB of memory, counted per schema from its text and the subschemas
and references its compiled validator registers; the least recently used schema
leaves first and is compiled again when it returns.
