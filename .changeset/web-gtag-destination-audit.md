---
'@walkeros/web-destination-gtag': patch
---

Google Ads conversions now need a label: set `ads: { label: '...' }` in the
`settings` of every rule that should convert, because the rule's name is no
longer used as one. Set `ads.currency: 'EUR'` if you relied on the former
default, or map `currency`; a value without a currency is sent without one and
draws a warning.

Conversions carry the event id as `transaction_id` unless you map one, so Google
counts a repeated one once. Consent Mode always starts with Google's four
parameters denied, and the new settings `ads_data_redaction` and
`url_passthrough` go out before any tool starts. A field a rule removes stays
out for every tool, and GTM no longer mixes nested data of one event into the
next.
