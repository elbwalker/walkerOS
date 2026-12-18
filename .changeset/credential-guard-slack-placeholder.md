---
'@walkeros/config': patch
---

The build's credential check no longer rejects a Slack placeholder such as
`xoxb-example` in step examples or hints. It still fails the build on a value
shaped like a real Slack bot or user token: `xoxb-` or `xoxp-`, then numeric ids
and a secret, separated by dashes.
