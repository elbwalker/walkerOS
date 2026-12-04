---
'@walkeros/storybook-addon': patch
---

The Storybook addon now runs on Storybook 11 as well as Storybook 10.1 and
later; Storybook 10.0 is no longer supported. Projects on the CSF 4 config add
`walkerOS()` to `definePreview({ addons })`, and the panel says so while the
preview does not answer. Its panel now uses the walkerOS event log, with each
event as fields or JSON, and the walkerOS tag tree for the skeleton.
