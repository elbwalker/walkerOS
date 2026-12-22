---
'@walkeros/web-destination-linkedin': patch
---

Map a conversion's `id` and `value` as numbers: text is no longer converted and
goes out as mapped, with a warning. The Insight Tag now follows `config.consent`
alone and loads with the first event, no longer on a consent key that has to be
called `marketing`.

The currency now reaches LinkedIn under the name it reads. Every conversion
carries the event id unless you map `eventId`, so LinkedIn can match it with the
one your server sends. The quick start maps orders and sends only with
`marketing` consent.
