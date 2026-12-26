// Firestore security rules tests. Emulator only (demo-* project id); no
// production data is read or written. Run: npm test (in this directory).
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc,
} from 'firebase/firestore';

const ALICE = { uid: 'alice', email: 'Alice.Hunter@example.com' };
const BOB = { uid: 'bob', email: 'bob@example.com' };
const MALLORY = { uid: 'mallory', email: 'mallory@example.com' };
const ADMIN = { uid: 'admin1', email: 'admin@example.com' };

// Same as encodeEmail() in hunting-partners.js.
const encodeEmail = (e) => e.toLowerCase().replace(/\./g, ',').replace(/@/g, '__at__');

let env;

const as = (u, extra = {}) => env.authenticatedContext(u.uid, { email: u.email, ...extra }).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const admin = () => as(ADMIN, { admin: true });

async function seed(fn) {
  await env.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore()));
}

async function seedFriendship(a, b, statusOnA, statusOnB) {
  await seed(async (db) => {
    if (statusOnA) await setDoc(doc(db, 'users', a.uid, 'friends', b.uid), { email: b.email, displayName: null, status: statusOnA, addedAt: new Date() });
    if (statusOnB) await setDoc(doc(db, 'users', b.uid, 'friends', a.uid), { email: a.email, displayName: null, status: statusOnB, addedAt: new Date() });
  });
}

const friendEntry = (u, status) => ({ email: u.email, displayName: null, status, addedAt: serverTimestamp() });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-huntsmart-rules',
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await seed(async (db) => {
    await setDoc(doc(db, 'users', ALICE.uid), { email: ALICE.email, loginCount: 1, subscriptionTier: 'free' });
    await setDoc(doc(db, 'users', BOB.uid), { email: BOB.email, loginCount: 1 });
    await setDoc(doc(db, 'users', ALICE.uid, 'bcSavedDraws', 'Elk_A_4-34'), { Species: 'Elk', Class: 'A', MU: '4-34' });
    await setDoc(doc(db, 'users', ALICE.uid, 'abSavedDraws', 'Moose_102'), { species: 'Moose', wmu: '102' });
    await setDoc(doc(db, 'visit_counters', 'c1'), { count: 1 });
  });
});

describe('the open-access exposure is closed', () => {
  test('unauthenticated clients cannot read any user data', async () => {
    await assertFails(getDoc(doc(anon(), 'users', ALICE.uid)));
    await assertFails(getDocs(collection(anon(), 'users')));
    await assertFails(getDoc(doc(anon(), 'users', ALICE.uid, 'bcSavedDraws', 'Elk_A_4-34')));
    await assertFails(getDoc(doc(anon(), 'usersByEmail', encodeEmail(ALICE.email))));
    await assertFails(getDocs(collection(anon(), 'visit_counters')));
  });

  test('unmatched collections are denied', async () => {
    await assertFails(getDoc(doc(anon(), 'zz_unmatched', 'x')));
    await assertFails(getDoc(doc(as(ALICE), 'zz_unmatched', 'x')));
    await assertFails(setDoc(doc(as(ALICE), 'zz_unmatched', 'x'), { a: 1 }));
  });

  test('a signed-in user cannot read or list other users', async () => {
    await assertFails(getDoc(doc(as(MALLORY), 'users', ALICE.uid)));
    await assertFails(getDocs(collection(as(MALLORY), 'users')));
    await assertFails(getDocs(collection(as(MALLORY), 'users', ALICE.uid, 'bcSavedDraws')));
    await assertFails(getDocs(collection(as(MALLORY), 'users', ALICE.uid, 'friends')));
  });

  test('a signed-in user cannot write another user', async () => {
    await assertFails(setDoc(doc(as(MALLORY), 'users', ALICE.uid), { loginCount: 0 }, { merge: true }));
    await assertFails(setDoc(doc(as(MALLORY), 'users', ALICE.uid, 'bcSavedDraws', 'x'), { Species: 'Elk', Class: 'A' }));
    await assertFails(deleteDoc(doc(as(MALLORY), 'users', ALICE.uid, 'bcSavedDraws', 'Elk_A_4-34')));
  });

  test('the email lookup cannot be listed', async () => {
    await assertFails(getDocs(collection(as(MALLORY), 'usersByEmail')));
  });
});

describe('profiles (auth.js, sync.js, hs-auth-attribution.js)', () => {
  test('owner reads and merges their own profile', async () => {
    await assertSucceeds(getDoc(doc(as(ALICE), 'users', ALICE.uid)));
    await assertSucceeds(setDoc(doc(as(ALICE), 'users', ALICE.uid), { lastLogin: serverTimestamp(), homeCity: 'kamloops' }, { merge: true }));
  });

  test('new user can create their profile', async () => {
    await assertSucceeds(setDoc(doc(as(MALLORY), 'users', MALLORY.uid), { email: MALLORY.email, createdAt: serverTimestamp(), totalSearches: 0 }, { merge: true }));
  });

  test('clients cannot set server-owned billing or admin fields', async () => {
    await assertFails(setDoc(doc(as(ALICE), 'users', ALICE.uid), { subscriptionTier: 'pro_annual' }, { merge: true }));
    await assertFails(setDoc(doc(as(ALICE), 'users', ALICE.uid), { subscriptionStatus: 'active' }, { merge: true }));
    await assertFails(setDoc(doc(as(ALICE), 'users', ALICE.uid), { admin: true }, { merge: true }));
    await assertFails(setDoc(doc(as(MALLORY), 'users', MALLORY.uid), { email: MALLORY.email, subscriptionTier: 'pro_annual' }));
  });

  test('existing server-owned fields do not block normal merges', async () => {
    await assertSucceeds(setDoc(doc(as(ALICE), 'users', ALICE.uid), { loginCount: 2 }, { merge: true }));
  });
});

describe('saved hunts (sync.js)', () => {
  test('owner saves, reads and removes BC and AB hunts', async () => {
    const db = as(ALICE);
    await assertSucceeds(setDoc(doc(db, 'users', ALICE.uid, 'bcSavedDraws', 'Moose_B_3-12'), { Species: 'Moose', Class: 'B', MU: '3-12', _key: 'Moose_B_3-12' }));
    await assertSucceeds(getDocs(collection(db, 'users', ALICE.uid, 'bcSavedDraws')));
    await assertSucceeds(deleteDoc(doc(db, 'users', ALICE.uid, 'bcSavedDraws', 'Moose_B_3-12')));
    await assertSucceeds(setDoc(doc(db, 'users', ALICE.uid, 'abSavedDraws', 'Elk_300'), { species: 'Elk', wmu: '300', _key: 'Elk_300' }));
    await assertSucceeds(getDocs(collection(db, 'users', ALICE.uid, 'abSavedDraws')));
  });

  test('accepted partner can read but not change saved hunts', async () => {
    await seedFriendship(ALICE, BOB, 'accepted', 'accepted');
    await assertSucceeds(getDocs(collection(as(BOB), 'users', ALICE.uid, 'bcSavedDraws')));
    await assertSucceeds(getDocs(collection(as(BOB), 'users', ALICE.uid, 'abSavedDraws')));
    await assertFails(setDoc(doc(as(BOB), 'users', ALICE.uid, 'bcSavedDraws', 'x'), { Species: 'Elk', Class: 'A' }));
    await assertFails(getDoc(doc(as(BOB), 'users', ALICE.uid)));
  });

  test('pending requests do not grant access', async () => {
    await seedFriendship(ALICE, BOB, 'pending_sent', 'pending_received');
    await assertFails(getDocs(collection(as(BOB), 'users', ALICE.uid, 'bcSavedDraws')));
    await seedFriendship(ALICE, BOB, 'pending_received', 'pending_sent');
    await assertFails(getDocs(collection(as(BOB), 'users', ALICE.uid, 'bcSavedDraws')));
  });

  test('being accepted on your own list does not grant access to theirs', async () => {
    // Bob marks Alice accepted on Bob's list only; Alice never accepted Bob.
    await seedFriendship(ALICE, BOB, null, 'accepted');
    await assertFails(getDocs(collection(as(BOB), 'users', ALICE.uid, 'bcSavedDraws')));
  });
});

describe('hunting partners (hunting-partners.js)', () => {
  test('full request → accept → remove flow works as the client performs it', async () => {
    const alice = as(ALICE);
    const bob = as(BOB);
    // Alice sends: own side + Bob's side.
    await assertSucceeds(setDoc(doc(alice, 'users', ALICE.uid, 'friends', BOB.uid), friendEntry(BOB, 'pending_sent')));
    await assertSucceeds(setDoc(doc(alice, 'users', BOB.uid, 'friends', ALICE.uid), friendEntry(ALICE, 'pending_received')));
    // Bob sees the request.
    await assertSucceeds(getDocs(collection(bob, 'users', BOB.uid, 'friends')));
    // Bob accepts: own side + Alice's side.
    await assertSucceeds(setDoc(doc(bob, 'users', BOB.uid, 'friends', ALICE.uid), friendEntry(ALICE, 'accepted')));
    await assertSucceeds(setDoc(doc(bob, 'users', ALICE.uid, 'friends', BOB.uid), friendEntry(BOB, 'accepted')));
    // Each can now read the other's saved hunts.
    await assertSucceeds(getDocs(collection(bob, 'users', ALICE.uid, 'bcSavedDraws')));
    await assertSucceeds(getDocs(collection(alice, 'users', BOB.uid, 'bcSavedDraws')));
    // Alice removes: both sides.
    await assertSucceeds(deleteDoc(doc(alice, 'users', ALICE.uid, 'friends', BOB.uid)));
    await assertSucceeds(deleteDoc(doc(alice, 'users', BOB.uid, 'friends', ALICE.uid)));
    await assertFails(getDocs(collection(bob, 'users', ALICE.uid, 'bcSavedDraws')));
  });

  test('decline deletes both sides', async () => {
    await seedFriendship(ALICE, BOB, 'pending_sent', 'pending_received');
    await assertSucceeds(deleteDoc(doc(as(BOB), 'users', BOB.uid, 'friends', ALICE.uid)));
    await assertSucceeds(deleteDoc(doc(as(BOB), 'users', ALICE.uid, 'friends', BOB.uid)));
  });

  test('nobody can mark themselves accepted on someone else\'s list', async () => {
    await assertFails(setDoc(doc(as(MALLORY), 'users', ALICE.uid, 'friends', MALLORY.uid), friendEntry(MALLORY, 'accepted')));
    // Even after sending a request, Mallory cannot self-accept on Alice's side.
    await assertSucceeds(setDoc(doc(as(MALLORY), 'users', ALICE.uid, 'friends', MALLORY.uid), friendEntry(MALLORY, 'pending_received')));
    await assertFails(setDoc(doc(as(MALLORY), 'users', ALICE.uid, 'friends', MALLORY.uid), friendEntry(MALLORY, 'accepted')));
    await assertFails(getDocs(collection(as(MALLORY), 'users', ALICE.uid, 'bcSavedDraws')));
  });

  test('requests cannot impersonate another email or carry extra fields', async () => {
    await assertFails(setDoc(doc(as(MALLORY), 'users', ALICE.uid, 'friends', MALLORY.uid), { ...friendEntry(BOB, 'pending_received') }));
    await assertFails(setDoc(doc(as(MALLORY), 'users', ALICE.uid, 'friends', MALLORY.uid), { ...friendEntry(MALLORY, 'pending_received'), note: 'x' }));
    await assertFails(setDoc(doc(as(MALLORY), 'users', ALICE.uid, 'friends', BOB.uid), friendEntry(MALLORY, 'pending_received')));
  });

  test('a third party cannot read or delete someone\'s friends', async () => {
    await seedFriendship(ALICE, BOB, 'accepted', 'accepted');
    await assertFails(getDoc(doc(as(MALLORY), 'users', ALICE.uid, 'friends', BOB.uid)));
    await assertFails(deleteDoc(doc(as(MALLORY), 'users', ALICE.uid, 'friends', BOB.uid)));
  });
});

describe('email lookup (usersByEmail)', () => {
  test('user creates only their own record, keyed by their own email', async () => {
    const key = encodeEmail(ALICE.email);
    await assertSucceeds(setDoc(doc(as(ALICE), 'usersByEmail', key), { uid: ALICE.uid, email: ALICE.email, displayName: null, createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as(MALLORY), 'usersByEmail', encodeEmail(BOB.email)), { uid: MALLORY.uid, email: BOB.email, displayName: null, createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as(MALLORY), 'usersByEmail', encodeEmail(MALLORY.email)), { uid: ALICE.uid, email: MALLORY.email, displayName: null, createdAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(MALLORY), 'usersByEmail', key), { uid: MALLORY.uid }));
  });

  test('signed-in users can look up one exact address', async () => {
    await seed(async (db) => setDoc(doc(db, 'usersByEmail', encodeEmail(BOB.email)), { uid: BOB.uid, email: BOB.email }));
    await assertSucceeds(getDoc(doc(as(ALICE), 'usersByEmail', encodeEmail(BOB.email))));
  });
});

describe('sign-in error log (auth.js)', () => {
  const entry = () => ({ timestamp: new Date(), method: 'google', errorCode: 'auth/popup-closed-by-user', errorMsg: 'cancelled', userAgent: 'test', isInApp: false, isMobile: false });

  test('anyone can append a well-formed entry', async () => {
    await assertSucceeds(addDoc(collection(anon(), 'auth_errors'), entry()));
  });

  test('malformed or oversized entries are rejected', async () => {
    await assertFails(addDoc(collection(anon(), 'auth_errors'), { ...entry(), extra: 1 }));
    await assertFails(addDoc(collection(anon(), 'auth_errors'), { ...entry(), errorMsg: 'x'.repeat(201) }));
    await assertFails(addDoc(collection(anon(), 'auth_errors'), { ...entry(), method: 'other' }));
  });

  test('only admins read it', async () => {
    await assertFails(getDocs(collection(anon(), 'auth_errors')));
    await assertFails(getDocs(collection(as(ALICE), 'auth_errors')));
    await assertSucceeds(getDocs(collection(admin(), 'auth_errors')));
  });
});

describe('admin dashboard (admin.html, admin-growth.js)', () => {
  test('admin claim can read users, saved hunts and counters', async () => {
    await assertSucceeds(getDocs(collection(admin(), 'users')));
    await assertSucceeds(getDocs(collection(admin(), 'users', ALICE.uid, 'bcSavedDraws')));
    await assertSucceeds(getDocs(collection(admin(), 'users', ALICE.uid, 'abSavedDraws')));
    await assertSucceeds(getDocs(collection(admin(), 'visit_counters')));
  });

  test('admin claim does not grant writes to other users', async () => {
    await assertFails(setDoc(doc(admin(), 'users', ALICE.uid), { loginCount: 0 }, { merge: true }));
  });

  test('admin: false or missing claim is not admin', async () => {
    await assertFails(getDocs(collection(as(ALICE, { admin: false }), 'users')));
    await assertFails(getDocs(collection(as(ALICE, { admin: 'true' }), 'users')));
  });
});

describe('server-owned billing collections', () => {
  test('owner reads own entitlement; nobody writes from the client', async () => {
    await seed(async (db) => setDoc(doc(db, 'billingEntitlements', ALICE.uid), { active: true }));
    await assertSucceeds(getDoc(doc(as(ALICE), 'billingEntitlements', ALICE.uid)));
    await assertFails(getDoc(doc(as(BOB), 'billingEntitlements', ALICE.uid)));
    await assertFails(setDoc(doc(as(ALICE), 'billingEntitlements', ALICE.uid), { active: true }));
    for (const c of ['premiumResearch', 'premiumResearchSandbox', 'billingEntitlementsSandbox', 'revenuecatEvents']) {
      await assertFails(getDoc(doc(as(ALICE), c, ALICE.uid)));
      await assertFails(setDoc(doc(as(ALICE), c, ALICE.uid), { a: 1 }));
      await assertFails(getDoc(doc(admin(), c, ALICE.uid)));
    }
  });
});
