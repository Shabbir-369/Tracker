import assert from 'node:assert/strict';

const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!host) {
  throw new Error('FIREBASE_DATABASE_EMULATOR_HOST must be set by firebase emulators:exec');
}

const DB_URL = `http://${host}`;
const NS = 'demo-tracker-default-rtdb';

function makeAuthToken(uid) {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: 'https://securetoken.google.com/demo-tracker',
      aud: 'demo-tracker',
      auth_time: Math.floor(Date.now() / 1000),
      user_id: uid,
      sub: uid,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      firebase: { sign_in_provider: 'google.com' },
    })
  ).toString('base64url');
  return `${header}.${payload}.`;
}

async function req(method, path, body, token) {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${DB_URL}${path}.json${sep}ns=${NS}${token ? `&auth=${token}` : ''}`;
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, ok: res.ok, data: json };
}

const alice = makeAuthToken('alice');
const bob = makeAuthToken('bob');

async function main() {
  // 1. Unauthenticated read & write denied
  const unauthRead = await req('GET', '/users/alice');
  assert.equal(unauthRead.ok, false, 'Unauth read must be denied');

  const unauthWrite = await req('PUT', '/users/alice/sessions/s0', { type: 'study' });
  assert.equal(unauthWrite.ok, false, 'Unauth write must be denied');

  // 2. Normal logging, commit append, and session history append by owner (alice) allowed
  const logPatch = await req(
    'PATCH',
    '/users/alice',
    {
      'sessions/s1': { type: 'problem', problemName: 'Two Sum', status: 'Solved', startedAt: 1000 },
      'history/s1/rev1': { revisedAt: 1000, status: 'Solved' },
      'commits/c1': { id: 'c1', seq: 1, time: 1000, message: 'First commit' },
    },
    alice
  );
  assert.equal(logPatch.ok, true, `Alice normal log+commit should succeed, got ${JSON.stringify(logPatch)}`);

  // 3. Another user (bob) denied reading or writing alice's data
  const bobRead = await req('GET', '/users/alice', undefined, bob);
  assert.equal(bobRead.ok, false, 'Other user read must be denied');

  const bobWrite = await req('PUT', '/users/alice/sessions/s_bob', { hack: true }, bob);
  assert.equal(bobWrite.ok, false, 'Other user write must be denied');

  // 4. Owner trash (soft-delete session) and restore allowed
  const trash = await req(
    'PATCH',
    '/users/alice',
    {
      'sessions/s1/deletedAt': 2000,
      'commits/c2': { id: 'c2', seq: 2, time: 2000, message: 'Trash s1' },
    },
    alice
  );
  assert.equal(trash.ok, true, 'Owner soft-delete + new commit allowed');

  const restore = await req(
    'PATCH',
    '/users/alice',
    {
      'sessions/s1/deletedAt': null,
      'commits/c3': { id: 'c3', seq: 3, time: 3000, message: 'Restore s1' },
    },
    alice
  );
  assert.equal(restore.ok, true, 'Owner restore + new commit allowed');

  // 5. Overwriting or deleting existing commit or history revision BEFORE unlock must be DENIED
  const overwriteCommit = await req(
    'PUT',
    '/users/alice/commits/c1',
    { id: 'c1', seq: 1, message: 'Tampered' },
    alice
  );
  assert.equal(overwriteCommit.ok, false, 'Overwrite commit before unlock must be denied');

  const deleteCommit = await req('DELETE', '/users/alice/commits/c1', undefined, alice);
  assert.equal(deleteCommit.ok, false, 'Delete commit before unlock must be denied');

  const overwriteHist = await req(
    'PUT',
    '/users/alice/history/s1/rev1',
    { revisedAt: 9999 },
    alice
  );
  assert.equal(overwriteHist.ok, false, 'Overwrite session history before unlock must be denied');

  // 6. Reject forged future unlock timestamp
  const badUnlock = await req(
    'PUT',
    '/users/alice/meta/historyUnlockAt',
    Date.now() + 999_999_999,
    alice
  );
  assert.equal(badUnlock.ok, false, 'Forged future historyUnlockAt must be rejected');

  // 7. JSON editor unlocks using RTDB serverTimestamp, edits commit history, and re-locks atomically
  const unlock = await req(
    'PUT',
    '/users/alice/meta/historyUnlockAt',
    { '.sv': 'timestamp' },
    alice
  );
  assert.equal(unlock.ok, true, `Server timestamp unlock should succeed, got ${JSON.stringify(unlock)}`);

  const editUnlocked = await req(
    'PATCH',
    '/users/alice',
    {
      'commits/c1': { id: 'c1', seq: 1, time: 1000, message: 'Edited via unlocked JSON editor' },
      'meta/historyUnlockAt': null,
    },
    alice
  );
  assert.equal(editUnlocked.ok, true, `Editing commit while unlocked should succeed, got ${JSON.stringify(editUnlocked)}`);

  // 8. After re-lock, editing commit history is DENIED again
  const overwriteAfterRelock = await req(
    'PUT',
    '/users/alice/commits/c1',
    { id: 'c1', seq: 1, message: 'Tampered after relock' },
    alice
  );
  assert.equal(overwriteAfterRelock.ok, false, 'Overwrite commit after relock must be denied');

  console.log('ALL 8 FIREBASE RTDB RULES EMULATOR CHECKS PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
