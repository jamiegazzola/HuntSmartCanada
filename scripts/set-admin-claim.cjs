#!/usr/bin/env node
// Grant or revoke the Firebase Auth `admin` custom claim that firestore.rules
// uses for the admin dashboard (admin.html). Run locally by a project owner
// with Firebase Admin credentials, for example:
//
//   GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json \
//     node scripts/set-admin-claim.cjs --email you@example.com
//   node scripts/set-admin-claim.cjs --uid <firebase-uid> --revoke
//
// Other existing custom claims on the account are preserved. The user must
// sign out and back in (or the page forces a token refresh) to pick it up.
'use strict';

const admin = require('firebase-admin');

function parseArgs(argv) {
  const out = { revoke: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--revoke') out.revoke = true;
    else if (arg === '--email') out.email = argv[++i];
    else if (arg === '--uid') out.uid = argv[++i];
    else if (arg === '--project') out.project = argv[++i];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!out.email === !out.uid) throw new Error('Pass exactly one of --email or --uid.');
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  admin.initializeApp(args.project ? { projectId: args.project } : undefined);
  const auth = admin.auth();
  const user = args.uid ? await auth.getUser(args.uid) : await auth.getUserByEmail(args.email);
  const claims = { ...(user.customClaims || {}) };
  if (args.revoke) delete claims.admin;
  else claims.admin = true;
  await auth.setCustomUserClaims(user.uid, claims);
  console.log(`${args.revoke ? 'Revoked' : 'Granted'} admin claim for uid ${user.uid}.`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
