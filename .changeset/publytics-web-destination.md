---
'@walkeros/web-destination-publytics': minor
---

New Publytics web destination for cookieless analytics. With `loadScript` it
loads the Publytics manual script for the configured site ID (`domain`, one or
more comma-separated), installs the `publytics` queue and sends each event as
`publytics(name, data)`, custom dimensions under `props`. A `page view` is sent
as the `pageview` Publytics counts, with no mapping needed.
