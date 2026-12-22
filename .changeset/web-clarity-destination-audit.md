---
'@walkeros/web-destination-clarity': patch
---

With `settings.consent`, a Clarity category is now granted only when every
consent key mapped to it is granted, so check categories that several keys
share. Before, the last key decided.

Tags and ids are sent as mapped, and a warning names each one Clarity cannot
take. An error line says that Clarity keeps recording without cookies after a
revocation until the page is left, and a warning says when another Clarity
project already runs on the page. The quick start sends only with `analytics`
consent.
