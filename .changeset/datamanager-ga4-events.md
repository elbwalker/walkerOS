---
'@walkeros/server-destination-datamanager': minor
'@walkeros/cli': patch
---

The Data Manager destination now sends GA4 events with walkerOS identity by
default (client and session IDs converted from `user.device` and `user.session`,
the user ID from `user.id`), with event parameters, user properties, device and
location fields and a default event name; with a Google Analytics entry,
`page_location` and `page_referrer` (the full URLs) and the screen size go to
Google by default, each under a mapped value. Both ad consent fields go on every
event through a `como` map like the gtag destination's, `CONSENT_DENIED` for a
key the event does not grant; the settings `consent`, `consentAdUserData` and
`consentAdPersonalization` are removed, so set `como` instead. Values past
Google's limits, such as a long ID or a lower-case currency, are sent as
configured and named on a warning line instead of being cut or changed.
