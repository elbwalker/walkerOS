---
'@walkeros/mcp': patch
---

The output schemas of `flow_load`, `flow_bundle`, `flow_simulate` and
`flow_examples` now allow the `_hints` these tools answer with. `flow_load` also
allows the other root keys of a loaded flow, such as `$schema` and `variables`.
Clients that validate structured content no longer reject the answers.
