---
'@walkeros/web-destination-pinterest': patch
---

New settings cover Pinterest's privacy switches: `ldp` turns on Limited Data
Processing before any event, and `loadOptions` turns off the tag's own cookies
and local storage. An `ldp` of the wrong form fails the start. The quick start
sends orders as `checkout`, skips events Pinterest does not know and sends only
with `marketing` consent.

An error line says when Pinterest keeps an email or id whose consent was
withdrawn, since its tag cannot remove one: require that consent in
`config.consent`.
