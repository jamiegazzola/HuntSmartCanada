# Metered premium research — isolated implementation phase 1

## Approved interaction
- Twenty-five lifetime complimentary research unlocks per authenticated account.
- Each hunt's historical harvest and detailed zone map share one canonical hunt key.
- Species distribution detail, harvest map and hunter-density map each use one key per species and province.
- Browsing, basic range, basic odds, regulatory information, revisits, panning, zoom and refresh are free.
- A deliberate unlock button is the only action that should spend a credit.
- Paid access is unlimited while an authoritative entitlement is active. Paid browsing does not consume complimentary credits.
- Proposed CAD membership prices: 3.49 monthly / 24.99 annually.

## Implemented
`premium-access.cjs` implements the server-side transactional policy with separate production and sandbox ledgers and entitlement collections. Server-only caller must verify Firebase ID tokens and resolve the requested resource from a trusted catalogue. All simultaneous requests use a single Firestore document per account, making duplicate debit prevention and the lifetime cap transactional. Unknown resources fail without debit. Entitlement environment and expiry are checked. New collections are explicitly client-denied in Firestore rules.

Run `node scripts/test-premium-access.cjs` for the policy tests; the mock serializes transactions to exercise simultaneous requests. Actual Firestore contention and rules must additionally be tested in an emulator before any deployment.

## Deliberately not enabled
This branch does not export a callable endpoint, activate billing or deploy rules; an explicitly opt-in browser test alters hunt-detail presentation only. Current production remains free. This is a service foundation, not a complete paywall. There are public harvest values in draws.json, Alberta data and built app assets, zone geometry in public assets, and multiple display paths (map inspector, hunt detail, search cards, compare, saved data, public research pages). The species viewer also has a separate existing access mechanism. Simply obscuring sections will not protect these assets.

## Next integration work
1. Build a trusted canonical catalogue from existing BC and AB identities (including seasonal draw identity where applicable), inventory all data deliveries, classify approved free vs premium fields, and prevent premium leakage from public assets, cache/service worker, and other routes. Preserve publicly available official regulatory boundary descriptions.
2. Create a separately configured sandbox Firebase project/emulator, route sandbox RevenueCat events to sandbox entitlement storage only, verify authenticated endpoints, and return protected resource data only after valid entitlement or persisted unlock. Resolve resource and check availability before spending. Requests must be explicit, authenticated, and idempotent; never trust client-supplied UID, credit count or environment.
3. Wire the hunt detail and species-map UI to the service with accessible explicit buttons, shared remaining counter, no automatic debit and no double charges. Basic distribution displays source-supported range; advanced shows supported abundance only, never inferred density.
4. Connect RevenueCat and Stripe sandbox, verify offering identifiers and prices, simulate renewals, cancellation, expiry, failure and logout/account switches. Live catalogue creation requires approved tax treatment.
5. Verify desktop/mobile/PWA, real Firestore emulator contention/rules, protected asset requests, and checkout. Obtain explicit production approval before release.

No production data is written by the tests. Do not merge this branch or enable payments before protected resource serving is implemented and verified.

## Opt-in main-site usability test
`/?premium-test=1` enables a **browser-only** BC/AB hunt-detail experiment. No account credit ledger or checkout is activated. The counter persists locally, and reset affects only the preview key. Existing non-test sessions are unchanged. BC zone map and harvest statistics are visually gated together; AB harvest statistics are gated (the AB detail has no embedded zone map). Distribution and map-wide gates remain unimplemented. This preview is not access control; data is still public. Do not use it to enforce payments.

## Stripe sandbox checkout test
Opt in with `/?premium-test=1&billing-test=1`, sign in, open a hunt and select Test subscription. The SDK key is sandbox-only, the SDK verifies its sandbox status and identity, and checkout is restricted to the two exact sandbox Stripe price IDs and CAD amounts. RevenueCat test identities use `hs-sandbox-<Firebase UID>` so the existing production webhook does not resolve these as existing users. Normal access stays free. Sandbox entitlements unlock the browser preview only; no live checkout or production entitlement is activated. Server-side webhook isolation and secure dataset delivery remain required before launch.

### Inline hunt cards
The opt-in preview now applies to collapsed harvest badges and expanded BC/AB result and saved hunt cards, plus full-screen details. A persistent test indicator and explicit unlock buttons share the same browser ledger. The free draw odds and regulatory information remain accessible. This is UI simulation, not production security; maps outside cards, comparisons and public data remain accessible until protected delivery is implemented.
