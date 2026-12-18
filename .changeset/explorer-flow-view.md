---
'@walkeros/explorer': patch
---

`FlowView` shows one flow of a flow file as a canvas or as its JSON, with the
parts it adds highlighted and listed below, and `FlowProof` shows its step
examples as one row per event, each step saying what it did and opening the
example. `flowMapProps` and `proofRows` read a flow file into both, and
`FlowMap` takes an `aria-label`.
