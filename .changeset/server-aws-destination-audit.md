---
'@walkeros/server-destination-aws': patch
---

SNS: check your subscriptions' filter policies, since a mapped number is now
sent as a `Number` attribute and a list as `String.Array`, where both were text.
A policy that matches a number as text, like `["25"]`, needs
`[{ "numeric": ["=", 25] }]`. An attribute that resolves to an object now fails
the push, unless it has the `DataType` form of the AWS SDK.

`walkeros setup` for SNS refuses unknown options and applies changed settings,
tags and subscription filters to a topic that already exists: grant it
`sns:TagResource` if you declare `tags`, and `sns:SetTopicAttributes` and
`sns:SetSubscriptionAttributes` for changes. For SNS and Firehose, a data
mapping that resolves to nothing sends nothing instead of the whole event, and a
rule's `remove` also strips an event sent without mapped data.
