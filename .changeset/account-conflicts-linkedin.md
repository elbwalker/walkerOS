---
'@walkeros/web-destination-linkedin': patch
---

Every LinkedIn request carries all partner IDs of the page, so a second LinkedIn
destination with another `apiKey` (partner ID) now fails with a `config` error
instead of sending every request to both accounts.
