---
'@walkeros/server-core': patch
'@walkeros/collector': patch
'@walkeros/web-destination-api': patch
'@walkeros/server-destination-api': patch
'@walkeros/server-destination-bing': patch
'@walkeros/server-destination-criteo': patch
'@walkeros/server-destination-ga4': patch
'@walkeros/server-destination-gravity': patch
'@walkeros/server-destination-linkedin': patch
'@walkeros/server-destination-meta': patch
'@walkeros/server-destination-mparticle': patch
'@walkeros/server-destination-openai-ads': patch
'@walkeros/server-destination-pinterest': patch
'@walkeros/server-destination-piwikpro': patch
'@walkeros/server-destination-reddit': patch
'@walkeros/server-destination-reditus': patch
'@walkeros/server-destination-slack': patch
'@walkeros/server-destination-snapchat': patch
'@walkeros/server-destination-tiktok': patch
'@walkeros/server-destination-twitter': patch
---

HTTP destinations now honour `config.timeout` for their request: a slow vendor
answer is waited for as long as the destination's timeout (10 seconds by
default), where server destinations used to cut it at a fixed 5 seconds.
`sendServer` defaults to the same 10 seconds, and the conformance kit now fails
a destination whose request stays open past its `config.timeout`.
