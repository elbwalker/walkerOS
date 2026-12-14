<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/web-destination-a7s

Lightweight web analytics for human and AI traffic with A7s Analytics (A7s.ai),
supporting URL privacy filtering, custom events and revenue tracking.

[Documentation](https://www.walkeros.io/docs/destinations/web/a7s) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/web-destination-a7s)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/a7s)

## Installation

```bash
npm install @walkeros/web-destination-a7s
```

## Quick start

```json
{
  "version": 4,
  "flows": {
    "default": {
      "config": {
        "platform": "web"
      },
      "destinations": {
        "a7s": {
          "package": "@walkeros/web-destination-a7s",
          "config": {
            "loadScript": true,
            "consent": { "analytics": true },
            "settings": {
              "siteKey": "site_example123"
            }
          }
        }
      }
    }
  }
}
```

This quick start gates A7s Analytics on the `analytics` consent key: the script
loads and walkerOS events are sent only once `analytics` is granted, and a
revocation stops sending further walkerOS events. Events queued on `window.a7s`
before the A7s script finishes loading may still be sent when it loads, even if
`analytics` is revoked in the meantime. Because the destination does not unload
the script once loaded, automatic page views recorded by the A7s script on
History API route changes are not stopped by revocation until the page reloads.
A7s Analytics sets no cookies, though by default it stores a random `a7s_vid`
identifier in `localStorage`; enable `cookieless: true` together with the site's
Cookieless setting to store nothing in the browser, or remove `consent` from
`config` where consent is not required.

Note that `a7s-privacy.js` automatically records page views on initial load and
History API route changes. If you set `loadScript: true` and want to avoid
duplicate page views when walkerOS also emits `page view`, map `page.view` with
`{ "silent": true }` (see the docs).

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/destinations/web/a7s**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
