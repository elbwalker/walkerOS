---
'@walkeros/cli': patch
---

`walkeros validate` now checks a validate step's examples with each example's
own `settings` merged over the step's, judges an example event that has only a
`name` by its event's rule, and its first-match route hint states the
consequence: a matching earlier entry keeps every later entry from running.

`resolvePointer` is no longer exported from `@walkeros/cli/examples`; import it
from `@walkeros/core/dev`.
