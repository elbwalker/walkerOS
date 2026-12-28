---
'@walkeros/web-destination-gtag': patch
---

Google Ads enhanced conversions no longer carry data of an earlier conversion on
the same page. Google's script adds new `user_data` to what it already holds, so
a conversion without a phone number was sent with the previous one. The
destination now clears `user_data` with `null` before every enhanced conversion.
