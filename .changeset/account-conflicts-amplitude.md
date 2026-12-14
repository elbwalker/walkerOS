---
'@walkeros/web-destination-amplitude': patch
---

Each Amplitude destination now runs its own client, and the new `instanceName`
setting puts it on a named Amplitude instance: a second project on one page
needs its own `instanceName`, and a second destination on one instance name with
another API key fails with a `config` error instead of sharing the first one's
identity and plugin events. Without `instanceName` a destination stays on
Amplitude's default instance. Session Replay records for one project per page: a
second destination with Session Replay for another project or with other replay
options fails with a `config` error.
