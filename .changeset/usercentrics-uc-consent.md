---
'@walkeros/web-source-cmp-usercentrics': patch
---

With the Usercentrics V3 script, the source now reads consent from `UC_CONSENT`,
which carries the committed state, so a decision reaches walkerOS on the page
where it is made, and a deny after a grant revokes at once. The flow start no
longer waits on the CMP, so an early `walker.js` cannot stall every source and
destination. A failed V3 consent read logs `consent read failed` at ERROR, and
`apiVersion: 'v2'` on a page with the V3 script logs an ERROR naming
`apiVersion: 'auto'` as the fix. The `v3EventName` setting is removed: delete it
from your flow, as validation now rejects it.
