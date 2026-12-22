---
'@walkeros/server-destination-klaviyo': patch
---

`user.id` is no longer sent as the external id by default, because Klaviyo never
merges such a profile with the same person's email profile. Set
`externalId: 'user.id'` to keep it; without it, an event that has no email and
no other mapped identifier now fails. Map revenue `value` to a number, since
text is no longer converted and draws a warning.

A mapped `uniqueId` that finds nothing now falls back to the event id. A rule
can now map its own `currency`, with `settings.currency` as the fallback, and
each person's profile is updated only when it changed. The quick start sends
only with `marketing` consent.
