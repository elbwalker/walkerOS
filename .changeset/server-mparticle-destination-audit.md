---
'@walkeros/server-destination-mparticle': patch
---

Remove `consent` from the settings: it is gone, because it gave every visitor
the same fixed consent state. Without `userIdentities`, `user.id` is now sent as
`customer_id`, and `user.device` becomes the device id, so an anonymous visitor
keeps one profile; set `userIdentities: {}` and `deviceId: false` to send
neither.

`ip` can now read the request, like `ingest.ip`, and a rule can name the screen
of a screen view with `screenName`. Identity keys mParticle does not define are
left out with an error line, and a warning names events older than 30 days,
which mParticle drops. The quick start sends only with `marketing` consent.
