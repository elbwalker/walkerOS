---
'@walkeros/web-destination-snowplow': patch
---

Set `trackerName: 'sp'` if other code on the page calls the destination's
tracker by that name: the default name is now the destination's id, so it no
longer takes over the page's own tracker. With `settings.consent`, set
`consentUrl`, `consentVersion` and `domainsApplied`, or the destination no
longer starts, and set `recordDenial: true` there if you need a record of a
refusal, which is no longer sent by default. Remove `performanceTiming` and
`geolocation` from `contexts`, and everything but `actionSchema` from
`snowplow`, which had no effect.

Plugins given as code need `settings.tracker`, and a function your settings need
but `settings.tracker` lacks fails the start instead of being skipped. Every
event carries its own time and the current user id, and values are sent as
mapped, so map a structured event's `value` to a number. The quick start sends
page views only, with `analytics` consent.
