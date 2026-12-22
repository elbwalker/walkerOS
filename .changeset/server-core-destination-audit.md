---
'@walkeros/server-core': minor
---

A server request no longer follows a redirect: an endpoint that answers with one
now fails the push, where the event could get lost and still count as delivered.
Set the final URL, with https and the right path, as the destination's endpoint.
A URL, header or method that cannot be sent fails before the request, and the
error never quotes it, since it can hold a credential.

For package authors, `hashUserData` now names each key in `dropped` with its
reason, like `ph (nothing left after normalizing)`, so adapt code that compares
these entries with bare keys. New are `normalizePhone`, `phoneE164`,
`phoneDigits`, `leftOutMessage`, `mapsKey` and `withoutRemovedKeys`, which makes
a rule's `remove` hold over values a step fills in itself, and `hashUserData`
can leave out every key a vendor does not define.
