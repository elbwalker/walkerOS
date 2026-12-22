---
'@walkeros/web-destination-api': patch
---

Requests sent with `fetch`, the default, no longer carry cookies or the page
address. Set `credentials: 'same-origin'` or `'include'` if your endpoint reads
cookies, and `referrerPolicy` if it reads the Referer. With
`transport: 'beacon'`, remove `headers` and any `method` other than POST: a
beacon ignored them, and the start now fails.

A beacon or XHR always sends cookies and the page address, so an error line at
start asks for `config.consent` where it is missing. An endpoint that answers a
`fetch` with a redirect fails the push, a data mapping that resolves to nothing
sends no request instead of the whole event, and a rule's `remove` also strips
an event sent without mapped data.
