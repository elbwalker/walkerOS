---
'@walkeros/web-destination-posthog': patch
---

The new `instanceName` setting sends a destination to its own named PostHog
instance, so two destinations can report to two projects on one page. A second
destination on the same instance with another API key or other options fails
with a `config` error instead of sending to the first project. A destination
whose named instance PostHog does not return fails with `vendor-not-ready`
instead of sending to the primary instance.
