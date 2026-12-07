---
'@walkeros/core': patch
---

Package lookups accept only valid npm package names and version specs and refuse
anything else before a request is made. Each package file read is limited to 1
MiB; a larger file fails the lookup with a message naming the limit.
