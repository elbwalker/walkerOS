---
'@walkeros/server-destination-api': patch
---

Change `method` if it is GET or HEAD: neither carries the event, so both now
fail, and the setting takes POST, PUT, PATCH or DELETE. An endpoint that answers
with a redirect fails the push too, so set its final URL.

A data mapping that resolves to nothing, for example behind a denied consent,
now sends no request; before, the whole event could go out in its place. A
rule's `remove` also strips the event when no data is mapped, and in a batch,
JSON text from `transform` joins the array as its value.
