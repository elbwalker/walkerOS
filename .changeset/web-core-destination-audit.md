---
'@walkeros/web-core': patch
---

`sendWeb` no longer follows a redirect when it sends with `fetch`: an endpoint
that answers with one now fails the push, so set its final URL. Requests with
`noCors`, beacons and XHR still follow redirects, because a browser cannot
refuse them there. The new option `referrerPolicy` sets which page address a
`fetch` request carries.
