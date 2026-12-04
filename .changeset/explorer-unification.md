---
'@walkeros/explorer': patch
---

`PromotionPlayground`, `BrowserBox`, `ArchitectureFlow`, `Preview`, the old
`Button`, `ButtonGroup` and the `Icon` re-export are removed in favour of the
design-system components; `ToggleButton` and the new `Tabs`, which announce the
selected tab to assistive technology, live in
`@walkeros/explorer/design/components`. `Code`, `CodeDiff`, `Box`, `Grid` and
`Header` are internal now: use `CodeBox`, `CodeView`, `CodeDiffBox` or
`CodeStatic`, and Iconify's own `Icon` from `@iconify/react`. `Playground` shows
its heading, eyebrow and lead only when given a `title`.
