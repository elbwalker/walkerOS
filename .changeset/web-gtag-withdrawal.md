---
'@walkeros/web-destination-gtag': patch
---

GA4 stops sending its automatic events, such as outbound clicks, once a visitor
withdraws the consent the destination requires in `config.consent`, and resumes
on a new grant. It uses Google's own off switch
(`window['ga-disable-<measurement id>']`), and leaves one your page set itself
alone. An event that still reaches GA4 while it is off is reported as not sent.
A destination without `config.consent`, with `como_advanced` or with
`ga4.init: false` never sets the switch, but one set by another destination on
the same property holds for it too.
