---
'@walkeros/web-source-session': patch
---

The device ID now expires `deviceAge` days (30 by default) after the visitor's
last visit in storage mode, not after its creation, so a visitor who keeps
returning keeps the same `user.device`. If your privacy notice states how long
the ID is stored, check its wording.
