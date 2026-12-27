import type { CommitDiff, CommitEntry, UserDatabase } from '../types/logs';

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'node';
  const ua = navigator.userAgent || '';
  if (/Mobile|Android|iPhone/i.test(ua)) return 'mobile-web';
  return 'desktop-web';
}

function getAtPath(obj: unknown, path: string): unknown {
  const parts = path.split('/').filter(Boolean);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let cur: any = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return null;
    cur = cur[p];
  }
  return cur === undefined ? null : cur;
}

function setAtPath(obj: unknown, path: string, value: unknown): void {
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 0) return;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let cur: any = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i]!;
    if (cur[key] == null || typeof cur[key] !== 'object') {
      cur[key] = {};
    }
    cur = cur[key];
  }
  const last = parts[parts.length - 1]!;
  if (value === null || value === undefined) {
    delete cur[last];
  } else {
    cur[last] = value;
  }
}

/**
 * Recursively strips `undefined` properties (which Firebase RTDB `update()` rejects).
 */
export function stripUndefined<T>(value: T): T {
  if (value === undefined) return null as T;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = stripUndefined(v);
    }
  }
  return out as T;
}

/**
 * Normalizes any value to match Firebase RTDB storage semantics:
 * - Drops `null`, `undefined`, and empty `{}` objects
 * - Sorts object keys deterministically
 */
function canonicalizeForDigest(value: unknown): unknown {
  if (value === null || value === undefined) return undefined;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((v) => {
      const c = canonicalizeForDigest(v);
      return c === undefined ? null : c;
    });
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  const out: Record<string, unknown> = {};
  for (const [k, v] of entries) {
    const c = canonicalizeForDigest(v);
    if (c !== undefined) {
      out[k] = c;
    }
  }
  if (Object.keys(out).length === 0) return undefined;
  return out;
}

/**
 * Deterministic 32-bit FNV-1a digest of the mutable user state
 * (invariant to Firebase RTDB empty-object stripping & key sorting).
 */
export function computeStateDigest(db: UserDatabase): string {
  const canonical = canonicalizeForDigest({
    curriculum: db.curriculum || {},
    sessions: db.sessions || {},
    plan: db.plan || {},
    daily: db.daily || {},
    logs: db.logs || {},
    settings: db.settings || {},
  });
  const payload = JSON.stringify(canonical ?? {});
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function extractMutableSnapshot(db: UserDatabase): Record<string, unknown> {
  return stripUndefined(
    JSON.parse(
      JSON.stringify({
        curriculum: db.curriculum || {},
        sessions: db.sessions || {},
        plan: db.plan || { base: null, changes: {} },
        daily: db.daily || {},
        logs: db.logs || {},
        settings: db.settings || {},
      })
    ) as Record<string, unknown>
  );
}

/**
 * Builds an atomic commit entry + RTDB multi-path update for any state mutation.
 * Uses `diffs` array (not path-keyed objects) so no RTDB object key ever contains `/` or `.`.
 */
export function buildCommitUpdate(
  prevDb: UserDatabase,
  message: string,
  patches: Record<string, unknown>,
  options: {
    nowMs?: number;
    device?: string;
    forceSnapshot?: boolean;
  } = {}
): {
  nextDb: UserDatabase;
  commitEntry: CommitEntry;
  rtdbPatches: Record<string, unknown>;
} {
  const nowMs = options.nowMs ?? Date.now();
  const device = options.device ?? getDeviceLabel();
  const nextDb: UserDatabase = JSON.parse(JSON.stringify(prevDb)) as UserDatabase;

  const diffs: CommitDiff[] = [];

  for (const [path, rawVal] of Object.entries(patches)) {
    const cleanVal = rawVal === undefined ? null : stripUndefined(rawVal);
    const beforeVal = stripUndefined(getAtPath(prevDb, path));
    diffs.push({
      path,
      before: beforeVal,
      after: cleanVal,
    });
    setAtPath(nextDb, path, cleanVal);
  }

  const existingCommits = Object.values(prevDb.commits || {});
  const maxSeq = existingCommits.reduce((m, c) => Math.max(m, c.seq || 0), 0);
  const seq = maxSeq + 1;
  const commitId = `c_${String(seq).padStart(5, '0')}_${nowMs.toString(36)}`;

  const digest = computeStateDigest(nextDb);
  nextDb.meta = { ...nextDb.meta, lastCommitDigest: digest };

  const includeSnapshot = options.forceSnapshot || seq === 1 || seq % 10 === 0;
  const commitEntry: CommitEntry = stripUndefined({
    id: commitId,
    seq,
    time: nowMs,
    device,
    message,
    diffs,
    ...(includeSnapshot ? { snapshot: extractMutableSnapshot(nextDb) } : {}),
  });

  nextDb.commits = { ...(nextDb.commits || {}), [commitId]: commitEntry };

  const rtdbPatches: Record<string, unknown> = {};
  for (const [path, rawVal] of Object.entries(patches)) {
    rtdbPatches[path] = rawVal === undefined ? null : stripUndefined(rawVal);
  }
  rtdbPatches[`commits/${commitId}`] = commitEntry;
  rtdbPatches['meta/lastCommitDigest'] = digest;

  return { nextDb, commitEntry, rtdbPatches };
}

/**
 * Reconstructs the mutable state at `targetCommitId` by finding the nearest
 * snapshot at or before that commit and replaying `diffs` forward.
 */
export function reconstructStateAtCommit(
  commitsMap: Record<string, CommitEntry> | undefined,
  targetCommitId: string
): Record<string, unknown> | null {
  const sorted = Object.values(commitsMap || {}).sort((a, b) => a.seq - b.seq);
  const targetIdx = sorted.findIndex((c) => c.id === targetCommitId);
  if (targetIdx < 0) return null;

  let snapIdx = -1;
  for (let i = targetIdx; i >= 0; i--) {
    if (sorted[i]!.snapshot) {
      snapIdx = i;
      break;
    }
  }
  if (snapIdx < 0) return null;

  const state = JSON.parse(JSON.stringify(sorted[snapIdx]!.snapshot)) as Record<
    string,
    unknown
  >;

  for (let i = snapIdx + 1; i <= targetIdx; i++) {
    const c = sorted[i]!;
    if (Array.isArray(c.diffs)) {
      for (const d of c.diffs) {
        setAtPath(state, d.path, d.after);
      }
    } else if (c.after) {
      for (const [path, val] of Object.entries(c.after)) {
        setAtPath(state, path, val);
      }
    }
  }

  return state;
}
