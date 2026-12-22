---
'@walkeros/web-destination-meta': patch
---

Set only one of `track` and `trackCustom` in a rule: `walkeros validate` now
warns about both. The new setting `dataProcessingOptions` turns on Meta's
Limited Data Use before the pixel starts, and a value of the wrong form fails
the start. An event handed to a pixel that a consent revocation has paused is
reported in an error line. The quick start sends only with `marketing` consent.
