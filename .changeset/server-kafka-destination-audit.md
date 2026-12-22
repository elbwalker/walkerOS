---
'@walkeros/server-destination-kafka': patch
---

Map the message key to text or a number: an object or a boolean now fails the
push, where the event name was used without a word. A key without a value still
falls back to the event name, now with a warning, and an event time that is no
number gets the time of receipt.

`walkeros setup` fails when the schema registry refuses a schema as
incompatible, which it reported as already registered, and when `config.setup`
holds an unknown option; it now sets the compatibility level before it registers
the schema. Requests and retries now fit within `config.timeout`, unless you set
`requestTimeout` or `retry` yourself. A data mapping that resolves to nothing
writes no message instead of the whole event, and a rule's `remove` also strips
an event written without mapped data.
