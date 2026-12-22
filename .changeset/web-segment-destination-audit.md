---
'@walkeros/web-destination-segment': patch
---

Segment's script no longer reads `ajs_uid`, `ajs_aid` and `ajs_event` from the
page address, since any link could identify a visitor as someone else. Set
`useQueryString: true` if your links rely on it.
`integrations: { "All": false }` now still delivers to Segment itself, where
nothing was sent; add `"Segment.io": false` to switch that off too.

Every call carries the event's own time, and an event Segment refuses is
reported in an error line. The quick start sends only with `analytics` consent.

Once the user id in `settings.identify` is gone, because its consent was
withdrawn or the person logged out, later events belong to a new anonymous
visitor instead of the last person. If your logout loads a new page, keep a rule
with `reset: true` for it. A numeric user id is sent as text, where it was
dropped.
