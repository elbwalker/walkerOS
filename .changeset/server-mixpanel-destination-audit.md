---
'@walkeros/server-destination-mixpanel': patch
---

Without an `identify` mapping, events now carry `user.device` and `user.id`, a
number as text, which Mixpanel joins to one person: set `identify` if your
project still uses Mixpanel's original ID merge. Remove `include` from
`settings`, where it never had an effect.

A request Mixpanel refuses now fails the push, because its detailed answers are
on by default; before, a wrong token counted as delivered. Every event carries
its id and time, so one sent twice is counted once, and a `union` or `remove`
value Mixpanel cannot take fails the event instead of leaving it hanging. The
quick start sends only with `analytics` consent.
