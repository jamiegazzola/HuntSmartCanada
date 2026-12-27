# Firestore security rules

`firestore.rules` is the source of truth for client access to Firestore. It is
**not deployed automatically**: no workflow or Netlify build publishes it.

## Why this changed (2026-12)
Read-only, unauthenticated probes of production returned "document not found"
(not "permission denied") for user profiles, saved hunts, friends lists, the
email lookup and an arbitrary unmatched collection. Firestore checks rules
before existence, so the live rules allowed unauthenticated reads on any path
and did not match this file. The admin page (`/admin`) and growth dashboard
read every user profile from the browser without signing in, which only worked
because of that open access.

## What the rules allow
| Path | Access |
|---|---|
| `users/{uid}` | Owner read/write (not `subscription*`, `admin`, `role`, `entitlements`); admin read |
| `users/{uid}/bcSavedDraws`, `abSavedDraws` | Owner read/write; accepted partner and admin read |
| `users/{uid}/friends/{friendUid}` | Owner read/write; the other person may only add a `pending_received` request or accept a request the owner sent them; either side may delete |
| `usersByEmail/{key}` | Signed-in exact-key get, no listing; write only your own record |
| `auth_errors` | Shape-checked create by anyone; admin read |
| `visit_counters` | Admin read |
| `billingEntitlements/{uid}` | Owner read |
| Premium, sandbox and RevenueCat collections | Server only |
| Everything else | Denied |

"Admin" means the Firebase Auth custom claim `admin: true`, set with
`scripts/set-admin-claim.cjs`. No email or UID is hard-coded.

## Tests
```bash
cd tests/firestore-rules && npm ci && npm test
```
Runs against the local emulator with a `demo-*` project id (Java required).
CI: `.github/workflows/firestore-rules-tests.yml`.

## Rollout (requires explicit production approval)
1. Back up the live rules: Firebase console → Firestore → Rules → copy the
   current version (it also keeps history).
2. Grant your own account the admin claim **before** deploying, or the admin
   dashboard will show "no admin access":
   `GOOGLE_APPLICATION_CREDENTIALS=… node scripts/set-admin-claim.cjs --email <you>`
3. Merge the app changes (admin sign-in gate, partners fix) and verify the
   deploy.
4. Deploy only the rules:
   `npx firebase deploy --only firestore:rules --project huntsmart-canada --config firebase.rules-test.json`
   (or paste `firestore.rules` into the console and Publish).
5. Smoke test: signed out, user paths return permission denied; signed in, save
   and remove a hunt, sign in to `/admin` with the admin account.
6. Roll back by republishing the backed-up rules if anything breaks.

## Known follow-ups
- Exact-email lookup still lets a signed-in user check whether an address has
  an account. Replace with invite links (planned partners redesign).
- Nothing in this repository writes `visit_counters`; if an external process
  wrote it from a browser, that write is now denied.
