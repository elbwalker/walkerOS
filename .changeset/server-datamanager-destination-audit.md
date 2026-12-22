---
'@walkeros/server-destination-datamanager': patch
---

A phone number without a leading + is now read as starting with its country code
and is sent; before, it was left out. Map national numbers with their country
code, since one that starts with a single 0 is still left out and any other is
read as another country's.

A field a rule removes now stays out also when the destination's own data, a
setting such as `userData` or a default such as the client IP supplies it. A
mapping that names `ipAddress` or `userAgent` replaces the built-in default even
when it resolves to nothing, so add a fallback to it if you relied on the
default. The quick start sends orders only, with the order id as the transaction
id.
