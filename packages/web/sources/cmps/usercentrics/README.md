<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/web-source-cmp-usercentrics

Integrates Usercentrics consent management with walkerOS using the official
Usercentrics events and consent getters, mapping category consent state to
walkerOS consent groups.

[Documentation](https://www.walkeros.io/docs/sources/web/cmps/usercentrics)
&bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/web-source-cmp-usercentrics)
&bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/web/sources/cmps/usercentrics)

## Installation

```bash
npm install @walkeros/web-source-cmp-usercentrics
```

## Quick start

```ts
import { startFlow } from '@walkeros/collector';
import { sourceUsercentrics } from '@walkeros/web-source-cmp-usercentrics';

await startFlow({
  sources: {
    consent: {
      code: sourceUsercentrics,
    },
  },
});
```

## How it works

The source uses Usercentrics' official integration surface, no custom data-layer
event is required:

1. V3 (`window.__ucCmp`, the current Usercentrics script): the source listens
   for `UC_CONSENT`, which Usercentrics sends whenever it applies a consent
   state (when the CMP initializes and after every decision) with the committed
   state as its detail. If the CMP initialized before the source, the source
   reads the stored state once through `__ucCmp.getConsentDetails()`. The flow
   start never waits on the CMP.
2. V2 (`window.UC_UI`): the source reads `UC_UI.getServicesBaseInfo()` at init,
   on `UC_UI_INITIALIZED`, and on `UC_UI_CMP_EVENT` decisions (`ACCEPT_ALL`,
   `DENY_ALL`, `SAVE`).

Consent is published per category, mapped via `categoryMap`, with
`elb('walker consent', state)`. On V3, a failed or malformed read logs
`consent read failed` at ERROR; `apiVersion: 'v2'` on a page that runs the V3
script logs an ERROR naming `apiVersion: 'auto'` as the fix.

## Timing considerations

A returning visitor's prior choice is applied on page load: on V3 from the
`UC_CONSENT` the CMP sends at its init, or from the one-time read when the CMP
initialized first; on V2 from the static read or on `UC_UI_INITIALIZED`.
First-visit defaults are suppressed under the default `explicitOnly: true`: only
a state the user has actively decided is published (V3
`consent.type === EXPLICIT`; V2 an `EXPLICIT` entry in the service consent
history). Set `explicitOnly: false` to publish any consent snapshot, including
implicit first-visit defaults.

## Settings

`explicitOnly` (default `true`) is the cross-version gate for "the user has
actively decided," applied identically for V2 and V3. The source listens to the
official Usercentrics events, so no data-layer event setup is needed.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/sources/web/cmps/usercentrics**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
