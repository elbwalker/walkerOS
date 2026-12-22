---
'@walkeros/server-destination-hubspot': patch
---

Data you map with `data` or `include` is now sent as event properties, where it
was ignored: define these properties on the event in HubSpot, or drop the
mapping. Map `objectId` to HubSpot's own record id, never to your user id.

A contact update HubSpot refuses no longer holds back the event: the event is
sent, then the push fails with HubSpot's status. Each event carries a fixed id,
so HubSpot stores one that is sent twice only once. The quick start sends
completed orders only, with `marketing` consent.
