---
'@walkeros/server-destination-piwikpro': patch
---

The visitor's IP and user agent are no longer sent by default. Map
`ip: 'ingest.ip'` and `userAgent: 'ingest.userAgent'` in the settings to keep
sending them.

Without an IP, visitors behind one server address no longer merge into one
session, and a visitor without a device id is recognised by the session id. A
mapped value outside Piwik PRO's documented type is sent as mapped with a
warning, where it failed the whole event, and a warning names hits older than 24
hours, which Piwik PRO drops. The quick start sends only with `analytics`
consent.
