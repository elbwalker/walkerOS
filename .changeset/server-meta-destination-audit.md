---
'@walkeros/server-destination-meta': patch
---

Map business data such as `value`, `currency` and `order_id` under
`custom_data`: Meta does not read it at the top level of an event, so it is now
left out there with an error line. Map phone numbers with their country code,
since one that starts with a single 0 is now left out instead of matching a
number in another country.

A mapping that names `client_ip_address` or `client_user_agent` replaces the
built-in default even when it resolves to nothing, so add a fallback to it if
you relied on the default. A rule's `remove` now also holds for
`settings.user_data` and that default. A mapped `opt_out` or data processing
option of the wrong type fails the push. The quick start maps page views and
orders and sends only with `marketing` consent.
