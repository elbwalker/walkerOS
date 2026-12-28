---
'@walkeros/web-source-shopify': patch
'@walkeros/server-transformer-shopify': patch
---

Shopify support: a web source that turns the customer events and consent of a
custom pixel into walkerOS events, and a server transformer that checks the
signature of Shopify webhooks and decodes orders, refunds and other topics. An
order carries the same event id from both.
