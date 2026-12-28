---
'@walkeros/core': patch
---

Security fix for server flows that take GET requests. One crafted request could
change a running flow until it restarted: stop its deliveries, or send its
events and a vendor's access token to another server. A few others could block
the server or use up its memory. A `__proto__` key is now left out. A number
above 1000 is no place in a list: it is read as a key, or left out when the list
exists already. The lists of one request hold at most 10,000 empty places
together. Update every walkerOS package of a flow that can be reached from
outside, then build and deploy it again.
