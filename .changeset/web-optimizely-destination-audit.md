---
'@walkeros/web-destination-optimizely': patch
---

Check `eventKey` in your rules' settings: it had no effect and now wins over the
rule's name as the Optimizely event key, so remove it where the name is the
right one. An `eventTags` mapping that does not resolve to an object now fails
the event.

A consent revocation also stops events the SDK had queued or stored, and
`eventStore: 'memory'` keeps them out of the browser's storage. A changed
attribute applies to the current visitor, and one whose consent was withdrawn is
no longer sent. A numeric user id is sent as text instead of failing the event,
and errors the SDK reports become error lines without the user id. The quick
start sends only with `analytics` consent.
