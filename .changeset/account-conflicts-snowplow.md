---
'@walkeros/web-destination-snowplow': patch
---

Every command now names the destination's tracker (`trackerName`, `sp` by
default), so a tracker the page created under another name no longer receives
this destination's events as well. A second destination with the same
`trackerName` and another collector or tracker setup fails with a `config`
error; for several collectors, use one destination each with its own
`trackerName`.
