---
'@walkeros/explorer': patch
---

`FlowBuilder` gives the server LinkedIn and X destinations a rule for completed
orders. Both send only the events a rule maps, so a flow built without one would
send nothing.
