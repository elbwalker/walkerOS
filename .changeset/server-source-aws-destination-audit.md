---
'@walkeros/server-source-aws': patch
---

`walkeros setup` for the SQS source now refuses unknown options in
`config.setup`: fix or remove the keys it names. Without `setup.region` it
creates the queue in `settings.region`, the region the source reads from,
instead of always `eu-central-1`. If an earlier setup created the queue in
`eu-central-1` and you want to keep it there, set `setup.region`.
