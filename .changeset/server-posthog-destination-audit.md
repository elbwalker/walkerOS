---
'@walkeros/server-destination-posthog': patch
---

An event without a user id is now sent as an anonymous event of its own, where
all of them shared the one person `anonymous`. A mapping that names `distinctId`
now decides alone: add `user.id` to it as a fallback if you relied on the
default when it resolves to nothing.

One visitor's consent revocation no longer stops the events of all others, and
every event carries its own time, so a delayed one lands where it belongs. The
quick start sends only with `analytics` consent.
