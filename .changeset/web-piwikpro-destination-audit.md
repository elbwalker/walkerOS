---
'@walkeros/web-destination-piwikpro': patch
---

Revoking consent now also deletes Piwik PRO's cookies and switches to anonymous
tracking at once, no longer with the next event. If you use a consent object in
`identified`, add `require: ["consent"]` to the destination, so a returning
visitor who agreed keeps their cookies.

Anonymous tracking reads no device data such as the screen size, and
`sessionIdStrictPrivacyMode: true` applies that to every event. A warning says
when `appId` or `url` has no effect because `loadScript` is off. The quick start
sends only with `analytics` consent.
