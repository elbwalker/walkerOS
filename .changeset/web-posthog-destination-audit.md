---
'@walkeros/web-destination-posthog': patch
---

`cookieless_mode: 'on_reject'` now works: the destination passes on
`config.consent`, or the consent named in the new setting `optIn` when events
are sent without a gate. Your own `loaded` callback runs, where it was replaced.

Every event carries its own time, a visitor who agreed is opted in once instead
of on every page, and an event PostHog drops is reported in an error line. The
quick start sends page views as `$pageview`, which PostHog's web analytics
reads, and only with `analytics` consent.

Once the user id in `settings.identify` is gone, because its consent was
withdrawn or the person logged out, later events belong to a new anonymous
visitor instead of the last person. If your logout loads a new page, keep a rule
with `reset: true` for it; a reset also keeps the visitor's opt-in or opt-out,
which PostHog forgets. A numeric user id is sent as text, where it was dropped.
