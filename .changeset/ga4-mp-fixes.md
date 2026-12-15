---
'@walkeros/server-destination-ga4': minor
---

The GA4 Measurement Protocol destination sends client and session IDs converted
from `user.device` and `user.session`, and `user.id` as the user ID, by default
instead of an ID made up per event, sends engagement time only when mapped, and
reads its ad consent signals through a `como` map like the gtag destination,
with the same default. It sends to the EU endpoint by default (`region`,
replacing `url`), reports Google's validation answer with `validateOnly`, and
logs a warning for each GA4 limit an event crosses instead of refusing or
changing values. A rule `name` is now sent as written (4.10 replaced its spaces
with `_`), and the default name is now snake case and lower case, so a flow
whose GA4 reports rely on the old event names sees new ones.
