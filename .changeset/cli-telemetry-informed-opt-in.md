---
'@walkeros/cli': patch
'@walkeros/mcp': patch
---

`walkeros telemetry enable` now prints what is sent, to whom, for how long and
how to withdraw, and `walkeros telemetry disable` deletes the installation id. A
running CLI command or MCP server reads the choice before each event, so it
stops sending at once after opting out.
