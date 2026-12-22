---
'@walkeros/server-destination-amplitude': patch
---

The settings `optOut` and `include` are gone. Set `disabled: true` on the
destination instead of `optOut`, which left in place makes every event fail, and
move `include` out of `settings`, to the destination's config or the rule
itself.

Without an `identify` setting, events now carry `user.id` and `user.device`, so
Amplitude no longer refuses them for a missing id, and every call carries the
event's own time. One visitor's consent revocation no longer stops the events of
all others, and two Amplitude destinations no longer share one API key. The
quick start sends only with `analytics` consent.
