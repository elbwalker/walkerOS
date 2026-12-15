---
'@walkeros/transformer-ga4': patch
'@walkeros/web-core': patch
'@walkeros/web-destination-gtag': patch
'@walkeros/web-destination-d8a': patch
---

`@walkeros/transformer-ga4` now exports Google's helpers: `normalizeEventName`,
the Consent Mode resolver with its default map, and `toGoogleClientId` and
`toGoogleSessionId`, which turn walkerOS device and session IDs into Google's
client and session ID formats with one documented hash. Importing them does not
bundle the decoder. `@walkeros/web-core` no longer exports `ConsentMapping`,
`ConsentModeValue`, `DEFAULT_CONSENT_MODE_MAPPING`, `consentModeParameters` and
`resolveConsentMode`: import them from `@walkeros/transformer-ga4`.
