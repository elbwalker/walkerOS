---
'@walkeros/server-destination-customerio': patch
---

Give every rule with `destroy` or `suppress` a `silent: true` and no `identify`,
`page` or `addDevice`: otherwise its events now fail, because any such call
could create the deleted person again. A rule that lacks a value its call needs,
such as the person or the device id, fails too instead of doing nothing.

The anonymous id now comes from `user.device`, then `user.session`, and joins a
visitor's earlier events to the person; set `anonymousId: 'user.session'` to
keep the old ids. `sendEmail` and `sendPush` now reach Customer.io, and an event
sent twice is counted once. The quick start sends only with `marketing` consent.
