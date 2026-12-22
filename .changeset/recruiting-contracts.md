---
'@walkeros/core': patch
---

Adds two default contracts for careers sites: `recruiting` for the web journey
from the job list to the sent application, and `hiring` for server flows, which
adds the stages an applicant tracking system reports. Both join web and server
events through one application reference. `filter apply` moves from `travel` to
`default`, so every contract has it.
