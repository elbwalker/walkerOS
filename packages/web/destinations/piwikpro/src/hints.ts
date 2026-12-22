import type { Hint } from '@walkeros/core';

export const hints: Hint.Hints = {
  'identified-consent': {
    text: 'settings.identified controls identified or anonymous tracking. Absent or true: identified, the Piwik PRO default. false: anonymous from init, without tracker cookies and in strict privacy mode, so the tracker does not read the device (disableCookies, deleteCookies, setUserIsAnonymous(true), setSessionIdStrictPrivacyMode(true)). A consent object like { "marketing": true }: anonymous and cookieless until that consent is granted, then enableCookies, setSessionIdStrictPrivacyMode(false) and deanonymizeUser merge the anonymous session into the identified visitor; a revocation switches back at once. Set require: ["consent"] next to a consent object: the destination then starts on the page\'s first consent state, so a returning visitor who granted keeps the cookies, which init would otherwise delete on every page until the grant arrives. That needs a CMP source or a walker consent command on every page: without one the destination never starts and sends nothing. Keep config.consent for the states that gate tracking at all and do not repeat the identified states there: a destination needs only one of its config.consent states granted, so next to another state the repeated one lets events through on its own, and as the only state it queues every event until granted, so no anonymous hit is sent.',
    code: [
      {
        lang: 'json',
        code: '{ "consent": { "analytics": true }, "require": ["consent"], "settings": { "identified": { "marketing": true } } }',
      },
    ],
  },
  'custom-dimensions': {
    text: 'customDimensions maps bare dimension ids to Mapping Values, at destination level (every hit) and at rule level (wins per key); a dimensions object the mapping passes as the method argument wins over both. trackEvent, trackGoal, trackSiteSearch and trackLink get { "dimension<id>": value } as their dimensions argument, values percent-encoded. Every other portable method (trackPageView, the content and ecommerce methods, ping) is wrapped: setCustomDimensionValue before the hit, then rule-only dimensions are deleted and destination values set again, so rule values never leak into automatic hits such as outlinks. Requires Piwik PRO tracker 15.3 or later.',
    code: [
      {
        lang: 'json',
        code: '{ "settings": { "customDimensions": { "1": "globals.pagegroup" } }, "mapping": { "product": { "add": { "name": "trackEvent", "data": { "set": ["entity", "action", "data.name"] }, "settings": { "customDimensions": { "2": "data.size" } } } } } }',
      },
    ],
  },
  'portable-methods': {
    text: 'rule.name is a Piwik PRO JS API method and data resolves to its positional arguments (an array built with set is spread). The 13 portable methods (trackPageView, trackEvent, trackGoal, trackSiteSearch, trackLink, trackContentImpression, trackContentInteraction, ecommerceProductDetailView, ecommerceAddToCart, ecommerceRemoveFromCart, ecommerceCartUpdate, ecommerceOrder, ping) copy unchanged to the server destination @walkeros/server-destination-piwikpro. Any other _paq command, such as setUserId, works on web by explicit name but is web-only.',
    code: [
      {
        lang: 'json',
        code: '{ "order": { "complete": { "name": "trackEvent", "data": { "set": ["entity", "action", "data.id"] }, "settings": { "goalId": "goal-uuid", "goalValue": "data.value" } } } }',
      },
    ],
  },
  'unmapped-events': {
    text: 'An event without a rule name that is not a page view sends only its goal when the rule has settings.goalId, and otherwise fails with missing-input; add an ignore: true rule for events you do not send. A named rule with silent: true also sends only its goal. To keep other events out of the destination entirely, ignore everything with a wildcard and keep the page view explicitly.',
    code: [
      {
        lang: 'json',
        code: '{ "mapping": { "*": { "*": { "ignore": true } }, "page": { "view": {} } } }',
      },
    ],
  },
};
