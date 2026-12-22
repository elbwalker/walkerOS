---
'@walkeros/server-destination-bing': patch
---

Page views now go out as `pageLoad` events instead of custom events: set
`eventType: 'custom'` in the rule's settings to keep the old form. Microsoft's
own event fields, such as `eventTime` or `adStorageConsent`, are read from the
top level of the mapped data instead of ending up in `customData`, and a mapped
`adStorageConsent` that resolves to nothing is sent as denied.

Map phone numbers with their country code, since one that starts with a single 0
is now left out. A mapping that names `clientIpAddress` or `clientUserAgent`
replaces the built-in default even when it resolves to nothing, so add a
fallback to it if you relied on the default. A rule's `remove` now also holds
for `settings.user_data` and that default. The quick start maps page views and
orders and sends only with `marketing` consent.
