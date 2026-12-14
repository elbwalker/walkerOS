---
'@walkeros/web-core': patch
---

When a script `loadVendor` loaded for one destination already runs on the page
with other attributes, a second destination now fails with a `config` error
instead of reusing that script for its own account. The new
`claimVendorAccount(vendor, account, doc)` lets a destination whose vendor runs
one account per page claim it in `init`: the first destination keeps the page,
and another account or other once-read options fail with `config`. It takes the
once-read options as a fourth argument, and its error names the accounts but
never an option value.
