# Publytics API reference

The vendor facts this destination relies on. Every fact names the vendor's own
reference, the date it was read and a short verbatim quote. Update this file
before changing the calls the destination makes.

This is a script (SDK) destination: it loads the Publytics tracking script and
calls its `publytics` global. The script builds and sends the request itself, so
the request rows below describe the script's call, not an HTTP body.

| Fact                                            | Value                                                                                                                                              | Source (vendor URL)                                                     | Read on    | Quote                                                                                                                                                                                    |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Version used                                    | `script.manual.min.js`, unversioned, served by Publytics                                                                                           | https://publytics.net/documentation/register-and-tag-a-website          | 2026-12-10 | `<script defer data-domain="example.com/EXMPL1" src="https://api.publytics.net/js/script.manual.min.js"></script>`                                                                       |
| Current version, deprecation, sunset            | Current script; no deprecation or sunset published                                                                                                 | https://publytics.net/documentation/register-and-tag-a-website          | 2026-12-10 | (none published)                                                                                                                                                                         |
| Endpoint and auth                               | The script posts to its own endpoint; the site is chosen by the script's `data-domain` site ID, no key                                             | https://publytics.net/documentation/register-and-tag-a-website          | 2026-12-10 | "Every website has it's own script which is created in the moment of the registration and only that script will work with your website."                                                 |
| Body: required fields                           | `publytics(name)`; a page view is the event named `pageview`                                                                                       | https://publytics.net/documentation/register-and-tag-a-website          | 2026-12-10 | `window.publytics = window.publytics \|\| function() { (window.publytics.q = window.publytics.q \|\| []).push(arguments) }; publytics('pageview');`                                      |
| Body: optional fields, list fields              | `{ props }`: custom dimensions, on page views and custom events; names use letters, digits and underscores                                         | https://publytics.net/documentation/how-to-track-custom-dimensions      | 2026-12-10 | `publytics('pageview', {props: {article_id: 123456, author_id: 101, article_title: "example title"}});` "Only alphanumeric and underscore characters are allowed in the dimension name." |
| Body: custom events                             | Any other name is a custom event, with or without `props`                                                                                          | https://publytics.net/documentation/how-to-track-custom-events          | 2026-12-10 | `publytics('event_name', { props: { dimension1: 'dimension1', dimension2: 'dimension2', } } )`                                                                                           |
| Several sites                                   | `data-domain` takes several site IDs separated by commas; every event goes to each                                                                 | https://publytics.net/documentation/how-to-use-multiple-tracking-script | 2026-12-10 | "insert it with as a comma separated list in the "data-domain" attribute of the script (e.g.: data-domain="trackingcode1,trackingcode2,trackingcode3")"                                  |
| Identity: hashed fields and normalization       | None sent by the destination; Publytics is cookieless                                                                                              | https://publytics.net/                                                  | 2026-12-10 | "No cookies, so no consent is needed to measure visits."                                                                                                                                 |
| Identity: fields sent in clear                  | None sent by the destination                                                                                                                       | -                                                                       | -          | -                                                                                                                                                                                        |
| Deduplication key and window                    | None                                                                                                                                               | -                                                                       | -          | -                                                                                                                                                                                        |
| Limits (batch, rate, payload, time window)      | One event per call; props must be scalar, up to 100 per event, values under 2000 characters (Publytics ingestion, confirmed by the Publytics team) | -                                                                       | 2026-12-10 | -                                                                                                                                                                                        |
| Answers (status codes, rejections inside a 2xx) | The script sends in the background and reports nothing to the caller                                                                               | -                                                                       | -          | -                                                                                                                                                                                        |
| Test mode                                       | None; the script ignores events on `localhost`                                                                                                     | -                                                                       | -          | -                                                                                                                                                                                        |

## Vendor examples

From https://publytics.net/documentation/how-to-track-custom-dimensions, read on
2026-12-10:

```html
<script
  defer
  data-domain="example.com/EXMPL1"
  src="https://api.publytics.net/js/script.manual.min.js"
></script>
<script>
  window.publytics =
    window.publytics ||
    function () {
      (window.publytics.q = window.publytics.q || []).push(arguments);
    };
  publytics('pageview', {
    props: {
      article_id: 123456,
      author_id: 101,
      article_title: 'example title',
    },
  });
</script>
```

## Test-mode checks

| Date | Request (what changed) | Vendor answer |
| ---- | ---------------------- | ------------- |
