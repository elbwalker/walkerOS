---
'@walkeros/core': patch
'@walkeros/server-source-express': patch
'@walkeros/server-source-fetch': patch
'@walkeros/server-source-aws': patch
'@walkeros/server-source-gcp': patch
---

The request scope of server sources has a new optional field, `rawBody`: the
body as received, as text. Map it in `config.ingest` to check the signature of a
webhook.
