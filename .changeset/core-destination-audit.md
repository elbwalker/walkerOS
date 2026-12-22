---
'@walkeros/core': minor
---

Where a destination's `data` and a rule's `data` both map an object at the same
key, such as `user_data`, the two now merge one level deep and the rule's keys
win; before, the rule's object replaced the destination's. List a key in the
rule's `remove` to keep it out of that rule's events.

A consent gate on a value read from the request, such as the client IP, now
follows the consent of the event itself, no longer the collector's. Warnings and
failures are logged separately, so a warning no longer hides a failure with the
same cause for a minute, and a destination's warning no longer points to a
counter of failed events.

For package authors, `mappedData` and `withoutRemoved` return what a destination
should send, and `isSecureUrl` checks an endpoint that receives a credential.
