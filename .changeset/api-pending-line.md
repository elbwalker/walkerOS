---
'@walkeros/cli': patch
'@walkeros/mcp': patch
---

When the app answers `202`, a request that waits for a person's confirmation
such as deleting a project, `walkeros api` now prints
`waiting for confirmation: <url>` on stderr after the body, so a script or an
agent no longer reads it as done; the exit code stays 0. The local MCP server
now closes its user-data envelope against a closing tag in any case, and
`package_search` and `package_get` declare an object output. To run a saved flow
on the local MCP server, save it to a file with
`walkeros api GET /api/projects/{projectId}/flows/{flowId}`: the hosted config
link is gone.
