---
'@walkeros/server-destination-reditus': patch
---

Add a mapping rule for every conversion or payment you send: events without a
rule are now skipped, since Reditus takes no event name and read each as a
conversion.

A mapped value outside the type Reditus documents is sent as mapped with a
warning, where it was left out without a word. The quick start maps a signup and
sends only with `marketing` consent.
