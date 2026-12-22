---
'@walkeros/server-destination-matomo': patch
---

With `credentials.token` set, `url` must use https, or http to your own machine,
or the step no longer starts. If you pick the Matomo server per event, list the
servers in the new setting `urls` and let `url` resolve to one of its keys,
since an event can no longer name a server itself.

Hits without a mapped user agent are no longer dropped by Matomo as bot traffic;
map `userAgent` to keep real bots out of your reports. Events that carry nothing
to recognise a visitor by each count as a visitor of their own, reported with an
error line, instead of merging into one. The quick start sends only with
`analytics` consent.
