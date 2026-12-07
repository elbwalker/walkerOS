---
'@walkeros/cli': patch
---

A step package whose name is not a valid npm package name is refused with an
error naming it; this includes a `config.bundle.packages` key used as a step's
`package` (local path steps are unchanged). A step package version or a
`config.bundle.packages` version longer than 100 characters is refused the same
way. `validate` resolves a flow's step packages once per flow instead of once
per step, so flows with many package steps validate in steady memory.
