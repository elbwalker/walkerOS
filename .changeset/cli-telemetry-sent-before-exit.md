---
'@walkeros/cli': patch
---

With telemetry enabled, `walkeros bundle`, `push` and `validate` now send their
usage event with the real outcome before the process ends, and a slow or
unreachable telemetry endpoint holds a command for about one second at most.
Exit codes are unchanged. Called from code, `bundleCommand`, `pushCommand` and
`validateCommand` now set `process.exitCode` instead of ending the process.
