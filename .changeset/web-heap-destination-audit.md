---
'@walkeros/web-destination-heap': patch
---

Revoking consent now stops Heap's own automatic capture too, not only the events
walkerOS sends; with Heap's current script, a new grant applies from the next
page. The exported type `HeapPropertyValue` is gone: use `unknown` instead.

A rule with `reset` also clears the event properties of the last person, and
lists in event data are sent instead of dropped. Once `settings.identify` finds
no id, because its consent was withdrawn or the person logged out, later events
belong to a new anonymous user instead of the last person.

An error line says when `disableTextCapture` cannot apply because Heap already
runs or `loadScript` is off: set it in your own Heap snippet. Warnings name
other load settings that cannot apply and values Heap does not take. The quick
start sends only with `analytics` consent.
