---
'@walkeros/web-destination-gtag': patch
---

The gtag destination sends page views, sales and leads to Google Floodlight
(Campaign Manager 360, Display & Video 360). Set `floodlight.advertiserId` in
the settings and name the activity in the rule, like
`floodlight: { activity: 'sales/purch0+transactions' }`. A list of activities
counts one event for each.
