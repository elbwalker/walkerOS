---
'@walkeros/web-destination-matomo': patch
---

Every page view now sets its own address and referrer first, so in a single-page
app each view counts for the right page. Custom dimensions are sent as mapped
instead of as text, and a warning names an object or a list. New is
`disableBrowserFeatureDetection`, which keeps screen size and plugins out of the
requests, and a warning says when `siteId` or `url` has no effect because
`loadScript` is off. The quick start sends only with `analytics` consent.
