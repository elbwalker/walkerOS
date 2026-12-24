---
'@walkeros/web-source-session': patch
---

Revoking the consent the session source requires now removes `user.session` and
`user.device` from the next event and deletes the stored IDs. Before, later
events on the page kept carrying them. The revocation starts no new session, and
with several keys in `consent` the IDs stay while one of them is still granted.
`walker.js` grows by 107 bytes (gzip), the device ID renewal included.
