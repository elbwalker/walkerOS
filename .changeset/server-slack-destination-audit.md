---
'@walkeros/server-destination-slack': patch
---

Remove `channel`, `dm`, `ephemeral` and `user` from rules that post through a
`webhookUrl`, or switch to a `token`: a webhook posts only to its own channel,
so the destination no longer starts with them. Replace
`retryConfig: 'fiveRetriesInFiveMinutes'` with `default`, which now retries
twice within `config.timeout`, or `none`.

Text from an event is shown as written, so it can no longer add links or
mentions to a message or break a block template. The default message shows the
data you map, and webhooks can reply in a thread. The quick start posts
completed orders only.
