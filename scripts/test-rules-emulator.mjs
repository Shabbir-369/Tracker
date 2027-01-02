import assert from 'node:assert/strict';
import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signOut
} from 'firebase/auth';
import {
  connectDatabaseEmulator,
  get,
  getDatabase,
  ref,
  remove,
  serverTimestamp,
  set,
  update
} from 'firebase/database';

const config = {
  apiKey: 'fake-api-key-for-emulator',
  authDomain: 'tracker-83156.firebaseapp.com',
  databaseURL: 'http://127.0.0.1:9000/?ns=tracker-83156-default-rtdb',
  projectId: 'tracker-83156'
};

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error('  ', err?.message || err);
    failed += 1;
  }
}

async function expectDenied(promise, label) {
  let denied = false;
  try {
    await promise;
  } catch (err) {
    const msg = String(err?.code || err?.message || err);
    if (msg.includes('PERMISSION_DENIED') || msg.includes('Permission denied')) {
      denied = true;
    } else {
      throw new Error(`${label}: expected PERMISSION_DENIED, got: ${msg}`);
    }
  }
  assert.equal(denied, true, `${label}: expected PERMISSION_DENIED but write/read succeeded`);
}

async function main() {
  const appA = initializeApp(config, 'userA');
  const authA = getAuth(appA);
  const dbA = getDatabase(appA);
  connectAuthEmulator(authA, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectDatabaseEmulator(dbA, '127.0.0.1', 9000);

  const appB = initializeApp(config, 'userB');
  const authB = getAuth(appB);
  const dbB = getDatabase(appB);
  connectAuthEmulator(authB, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectDatabaseEmulator(dbB, '127.0.0.1', 9000);

  const appAnon = initializeApp(config, 'anon');
  const dbAnon = getDatabase(appAnon);
  connectDatabaseEmulator(dbAnon, '127.0.0.1', 9000);

  const credA = await createUserWithEmailAndPassword(authA, 'usera@example.com', 'password123');
  const credB = await createUserWithEmailAndPassword(authB, 'userb@example.com', 'password123');
  const uidA = credA.user.uid;
  const uidB = credB.user.uid;

  // 1. Old v1 rules preserved
  await test('v1 owner can read/write users/{uid}/sessions and other user is denied', async () => {
    await set(ref(dbA, `users/${uidA}/sessions/s1`), { ok: true });
    const snap = await get(ref(dbA, `users/${uidA}/sessions/s1`));
    assert.deepEqual(snap.val(), { ok: true });
    await expectDenied(get(ref(dbB, `users/${uidA}/sessions/s1`)), 'other user v1 read');
    await expectDenied(set(ref(dbB, `users/${uidA}/sessions/s2`), { bad: true }), 'other user v1 write');
  });

  // 2. Empty account read
  await test('v2 empty account reads return null without error', async () => {
    const snap = await get(ref(dbA, `v2/users/${uidA}/profile`));
    assert.equal(snap.val(), null);
  });

  // 3. Unauthenticated & cross-user isolation on v2
  await test('unauthenticated and other user denied on v2/users/{uidA}', async () => {
    await set(ref(dbA, `v2/users/${uidA}/profile`), { name: 'Shabbir', passingYear: 2028, theme: 'light', updatedAt: Date.now() });
    await expectDenied(get(ref(dbAnon, `v2/users/${uidA}/profile`)), 'unauth read');
    await expectDenied(set(ref(dbAnon, `v2/users/${uidA}/profile/name`), 'Hacker'), 'unauth write');
    await expectDenied(get(ref(dbB, `v2/users/${uidA}/profile`)), 'other user read');
    await expectDenied(set(ref(dbB, `v2/users/${uidA}/profile/name`), 'Hacker'), 'other user write');
    await expectDenied(get(ref(dbB, `v2/users/${uidA}/events`)), 'other user events read');
  });

  // 4. Atomic write: task done + day summary + event create
  await test('v2 atomic multi-path write (done, day summary, event) and undo work', async () => {
    await update(ref(dbA, `v2/users/${uidA}`), {
      'tasks/2027-01-01/t1': { id: 't1', title: 'LC 2235', area: 'dsa', minutes: 30, order: 0, state: 'done', origin: 'auto', createdAt: 100 },
      'days/2027-01-01': { minutes: 30, completedCount: 1 },
      'events/ev-1': { id: 'ev-1', time: serverTimestamp(), path: 'tasks/2027-01-01/t1', source: 'task.done', newValue: { state: 'done' } }
    });
    const evSnap = await get(ref(dbA, `v2/users/${uidA}/events/ev-1`));
    assert.equal(evSnap.val()?.id, 'ev-1');
    assert.equal(typeof evSnap.val()?.time, 'number');

    await update(ref(dbA, `v2/users/${uidA}`), {
      'tasks/2027-01-01/t1/state': 'todo',
      'days/2027-01-01': { minutes: 0, completedCount: 0 },
      'events/ev-2': { id: 'ev-2', time: serverTimestamp(), path: 'tasks/2027-01-01/t1', source: 'task.undo', newValue: { state: 'todo' } }
    });
    const taskSnap = await get(ref(dbA, `v2/users/${uidA}/tasks/2027-01-01/t1`));
    assert.equal(taskSnap.val()?.state, 'todo');
  });

  // 5. Event immutability (cannot edit or delete without unlock)
  await test('v2 events cannot be modified or deleted when locked', async () => {
    await expectDenied(set(ref(dbA, `v2/users/${uidA}/events/ev-1/source`), 'tampered'), 'modify event locked');
    await expectDenied(remove(ref(dbA, `v2/users/${uidA}/events/ev-1`)), 'delete event locked');
    await expectDenied(remove(ref(dbA, `v2/users/${uidA}/events`)), 'delete all events');
    await expectDenied(set(ref(dbA, `v2/users/${uidA}`), {}), 'overwrite user root');
  });

  // 6. Fake past unlock timestamp rejected; real serverTimestamp unlock allows editing for 10 min
  await test('v2 fake historyUnlockAt rejected; valid serverTimestamp unlocks event edits', async () => {
    await expectDenied(
      set(ref(dbA, `v2/users/${uidA}/meta/historyUnlockAt`), Date.now() - 60_000),
      'backdated historyUnlockAt'
    );
    await set(ref(dbA, `v2/users/${uidA}/meta/historyUnlockAt`), serverTimestamp());
    await set(ref(dbA, `v2/users/${uidA}/events/ev-1/source`), 'edited-while-unlocked');
    const updated = await get(ref(dbA, `v2/users/${uidA}/events/ev-1/source`));
    assert.equal(updated.val(), 'edited-while-unlocked');

    // Lock again by clearing historyUnlockAt
    await set(ref(dbA, `v2/users/${uidA}/meta/historyUnlockAt`), null);
    await expectDenied(remove(ref(dbA, `v2/users/${uidA}/events/ev-1`)), 'delete after relock');
  });

  // 7. Field validations
  await test('v2 profile & date-key validations reject invalid data', async () => {
    await expectDenied(set(ref(dbA, `v2/users/${uidA}/profile/passingYear`), 1999), 'bad passingYear');
    await expectDenied(set(ref(dbA, `v2/users/${uidA}/profile/theme`), 'neon'), 'bad theme');
    await expectDenied(set(ref(dbA, `v2/users/${uidA}/tasks/not-a-date/t1`), { id: 't1' }), 'bad task date key');
    await expectDenied(
      set(ref(dbA, `v2/users/${uidA}/events/ev-bad`), { id: 'wrong-id', time: Date.now(), path: 'x', source: 'y' }),
      'mismatched event id'
    );
  });

  // 8. Timer persists across fresh connection read (simulating refresh)
  await test('v2 timer persists across fresh read and discards cleanly', async () => {
    await set(ref(dbA, `v2/users/${uidA}/timer`), {
      running: true,
      paused: false,
      title: 'LC 2235',
      area: 'dsa',
      startedAt: Date.now(),
      accumulatedMs: 0,
      updatedAt: Date.now()
    });
    const tSnap = await get(ref(dbA, `v2/users/${uidA}/timer`));
    assert.equal(tSnap.val()?.running, true);
    assert.equal(tSnap.val()?.title, 'LC 2235');
    await remove(ref(dbA, `v2/users/${uidA}/timer`));
    const after = await get(ref(dbA, `v2/users/${uidA}/timer`));
    assert.equal(after.val(), null);
  });

  await signOut(authA);
  await signOut(authB);
  console.log(`\nEmulator summary: ${passed} passed, ${failed} failed (uidA=${uidA.slice(0, 6)}, uidB=${uidB.slice(0, 6)})`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal emulator test error:', err);
  process.exit(1);
});
