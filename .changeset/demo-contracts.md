---
'@walkeros/core': patch
---

Adds the `sales` default contract for server flows. It extends `leadgen` and
holds `lead convert`, the won deal a CRM reports, which moves there from
`leadgen`. The travel contract gains `offer view`, `offer visible` and
`offer click` for the offers a travel site lists and shows.

The ids that join a site's events with another system are strings now: the lead
id and the account id in `leadgen` and `sales`, the booking number on
`booking start` and `booking complete`, and the subscription id on
`subscription start` and `subscription cancel`. Both systems compare the same
value, and a tagged id of digits shows as invalid instead of missing the join; a
system that uses numbers sends them as strings.

A contract you copied into a flow stays as it is. To follow, type these ids as
strings there and validate `lead convert` in a server flow against `sales`.
