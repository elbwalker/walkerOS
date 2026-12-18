---
'@walkeros/server-transformer-bot': patch
---

The bot transformer now names agents their operators document, among them
Claude-Agent and Amzn-User as AI agents acting for a person and MicrosoftPreview
and Google Web Preview as link previews; their events now score 90 with that
category, and Amzn-User no longer reads as human. The quick start, docs and
hints now pin context `fetch`, the web API destination's default transport:
under `beacon`, every event that destination sent at its defaults scored 75 as
automation. If you pinned `beacon` and your web API destination does not set
`transport: 'beacon'`, change it to `fetch`.
