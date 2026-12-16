---
'@walkeros/server-destination-datamanager': patch
---

New `doNotHash` setting for the Google Data Manager destination: `email`,
`phone`, `firstName` and `lastName` listed there are sent exactly as mapped, for
values your flow already hashed to SHA-256 hex. The destination no longer
guesses that a 64-character hex value is a digest: without `doNotHash` such a
value is treated like any other, so add `doNotHash` if you send digests.
