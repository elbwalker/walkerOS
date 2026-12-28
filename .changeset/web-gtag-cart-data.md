---
'@walkeros/web-destination-gtag': patch
---

Google Ads conversions can carry the products of an order: set `purchase: true`
next to the `label` in a rule's `ads` settings and map `items` and
`aw_merchant_id`. Without the switch nothing changes; a mapped `aw_merchant_id`
then draws a warning, because Google drops the products.
