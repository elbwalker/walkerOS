---
'@walkeros/mcp': patch
---

`flow_validate` now also reports unknown keys in a mapping rule's `settings` and
in `config.setup` as errors, so a flow that passed before can fail: fix or
remove the keys it names. The `add-step` prompt points an assistant to the
consent key in a package's minimal example and has it ask you which key your
consent banner sets.
