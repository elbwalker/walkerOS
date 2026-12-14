---
'@walkeros/web-destination-mixpanel': patch
---

The new `instanceName` setting sends a destination to its own named Mixpanel
instance, so two destinations can report to two projects on one page. A second
destination on the same instance with another token or other init options fails
with a `config` error instead of sending to the first project.
