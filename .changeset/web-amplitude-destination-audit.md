---
'@walkeros/web-destination-amplitude': patch
---

An event Amplitude refuses, for example because of a wrong API key, is now
reported in an error line instead of passing as sent. The quick start takes the
device id from `user.device`, so a visitor stays the same person across page
loads, and sends only with `analytics` consent. The session replay and
experiment plugins now accept newer compatible versions.

Once the user id in `settings.identify` is gone, because its consent was
withdrawn or the person logged out, later events belong to a new anonymous
visitor instead of the last person. If you map `device` too, give it the same
consent, since Amplitude counts events without a user for the last user of that
device. A numeric user id is sent as text, where it was dropped.
