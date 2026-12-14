---
'@walkeros/web-destination-fullstory': patch
---

A page runs one FullStory org, so a second FullStory destination with another
`orgId` or other init options now fails with a `config` error. Before, its
events went to the first destination's org.
