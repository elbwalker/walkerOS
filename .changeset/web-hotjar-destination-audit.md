---
'@walkeros/web-destination-hotjar': patch
---

The destination now loads Hotjar's own script instead of the `@hotjar/browser`
package, so a blocked script fails later events instead of counting them as
delivered. Remove data mappings from Hotjar rules: Hotjar events take a name
only, and a warning now says that the data is not sent.

User attributes without a user id are attached to the visitor instead of being
dropped, so they must hold no personal data. A warning says when another Hotjar
site already runs on the page.
