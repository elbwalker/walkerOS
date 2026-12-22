---
'@walkeros/web-destination-fullstory': patch
---

Revoking `config.consent` now always stops the recording, also when
`settings.consent` maps the same key to FullStory's consent flag only. Map a key
to `["capture", "consent"]` to control both.

A person is identified once, and released when the user id is gone or a rule
sets the new `reset`, so the next visitor on that browser is no longer recorded
as the last one. A blocked FullStory script fails later events instead of
counting them as delivered, and warnings name settings a FullStory already on
the page ignores. An EU organisation, whose `orgId` ends in `-eu1`, now loads
from and sends to its own region without a setting. The quick start sends only
with `analytics` consent.
