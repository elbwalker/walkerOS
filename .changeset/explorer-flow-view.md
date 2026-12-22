---
'@walkeros/explorer': patch
---

`FlowView` shows one flow of a flow file as a canvas or as its complete JSON:
`highlight` takes the JSON Pointers whose steps stand out, and `from` marks the
steps a reader's flow already has, linked to their page. `FlowProof` shows its
step examples as one row per event with its nested entities, each step saying
what it did, and opens the first outcome. `flowMapProps` and `proofRows` read a
flow file into both, and `FlowMap` takes an `aria-label` and, per stage, a
`linkLabel` that names its link. `StepExample` shows a string argument that
holds JSON, such as a request body, as formatted JSON.
