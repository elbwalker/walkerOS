---
'@walkeros/server-destination-openai-ads': patch
---

Completed orders now carry the order id as the id OpenAI deduplicates by, so
send the same order id from the OpenAI Pixel, or OpenAI can count the purchase
twice. Map phone numbers with their country code, since one that starts with a
single 0 is now left out. A mapping that names `ip_address` or `user_agent`
replaces the built-in default even when it resolves to nothing, and a rule's
`remove` now also holds for that default.

The built-in rules also send `user.id` hashed as the external id. With a mapping
of your own, events without a rule are skipped instead of failing, and an amount
or currency OpenAI does not accept is sent as mapped with a warning, where it
failed the whole conversion. The quick start sends only with `marketing`
consent.
