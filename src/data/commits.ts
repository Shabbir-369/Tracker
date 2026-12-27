import type { CommitDiff, CommitEntry, UserDatabase } from '../types/logs';
import type { PlanSeed } from '../types/plan';
import type { CurriculumTree } from '../types/tracker';

const OFFICIAL_A2Z_SOURCE = 'tuf-a2z';
export const WEEKLY_SNAPSHOT_INTERVAL_MS = 7 * 86_400_000;

export function stripCommitsForLocalStorage(
  db: UserDatabase
): Omit<UserDatabase, 'commits' | 'history'> {
  const { commits: _c, history: _h, ...rest } = db;
  void _c;
  void _h;
  return rest;
}

export function stripSnapshotsForEditor(
  commitsMap: Record<string, CommitEntry>
): Record<string, Omit<CommitEntry, 'snapshot'>> {
  const out: Record<string, Omit<CommitEntry, 'snapshot'>> = {};
  for (const [cid, entry] of Object.entries(commitsMap || {})) {
    if (!entry) continue;
    const { snapshot: _s, ...withoutSnap } = entry;
    void _s;
    out[cid] = withoutSnap;
  }
  return out;
}

export function mergeEditedCommitsPreservingSnapshots(
  prevCommits: Record<string, CommitEntry>,
  editedCommits: Record<string, CommitEntry>
): Record<string, CommitEntry> {
  const out: Record<string, CommitEntry> = {};
  for (const [cid, entry] of Object.entries(editedCommits || {})) {
    if (!entry) continue;
    const prevSnap = prevCommits?.[cid]?.snapshot;
    out[cid] =
      !entry.snapshot && prevSnap
        ? { ...entry, snapshot: prevSnap }
        : entry;
  }
  return out;
}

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
    const mapped = value
      .map((v) => canonicalizeForDigest(v))
      .filter((v) => v !== undefined);
    if (mapped.length === 0) return undefined;
    return mapped;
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
  const compactCurr: Record<string, unknown> = {};
  const a2zOverrides: Record<string, { latestStatus?: string; notes?: string; tags?: string[] }> = {};

  for (const [tid, t] of Object.entries(db.curriculum || {})) {
    if (!t) continue;
    if (t.source !== OFFICIAL_A2Z_SOURCE) {
      compactCurr[tid] = t;
      continue;
    }
    const customSubs: Record<string, unknown> = {};
    for (const [sid, s] of Object.entries(t.subtopics || {})) {
      if (!s) continue;
      const customProbs: Record<string, unknown> = {};
      for (const [pid, p] of Object.entries(s.problems || {})) {
        if (!p) continue;
        if (p.source === OFFICIAL_A2Z_SOURCE) {
          a2zOverrides[pid] = {
            latestStatus: p.latestStatus,
            ...(p.notes ? { notes: p.notes } : {}),
            ...(p.tags && p.tags.length > 0 ? { tags: p.tags } : {}),
          };
        } else {
          customProbs[pid] = p;
        }
      }
      if (s.source !== OFFICIAL_A2Z_SOURCE || Object.keys(customProbs).length > 0) {
        customSubs[sid] = { ...s, problems: customProbs };
      }
    }
    if (Object.keys(customSubs).length > 0) {
      compactCurr[tid] = { ...t, subtopics: customSubs };
    }
  }

  return stripUndefined(
    JSON.parse(
      JSON.stringify({
        curriculum: compactCurr,
        sessions: db.sessions || {},
        plan: {
          changes: db.plan?.changes || {},
          ...(db.plan?.base ? {} : { base: null }),
        },
        daily: db.daily || {},
        logs: db.logs || {},
        settings: db.settings || {},
        _omitStaticPlanBase: !!db.plan?.base,
        ...(Object.keys(a2zOverrides).length > 0 ? { _a2zOverrides: a2zOverrides } : {}),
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
  const seq = Math.max(prevDb.meta?.lastCommitSeq || 0, maxSeq) + 1;
  const commitId = `c_${String(seq).padStart(5, '0')}_${nowMs.toString(36)}`;

  const lastSnapshotTime = prevDb.meta?.lastSnapshotTime || 0;
  const includeSnapshot =
    options.forceSnapshot ||
    seq === 1 ||
    !lastSnapshotTime ||
    nowMs - lastSnapshotTime >= WEEKLY_SNAPSHOT_INTERVAL_MS;

  const digest = computeStateDigest(nextDb);
  nextDb.meta = {
    ...nextDb.meta,
    lastCommitDigest: digest,
    lastCommitSeq: seq,
    ...(includeSnapshot ? { lastSnapshotTime: nowMs } : {}),
  };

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
  rtdbPatches['meta/lastCommitSeq'] = seq;
  if (includeSnapshot) {
    rtdbPatches['meta/lastSnapshotTime'] = nowMs;
  }

  return { nextDb, commitEntry, rtdbPatches };
}

/**
 * Reconstructs the mutable state at `targetCommitId` by finding the nearest
 * snapshot at or before that commit and replaying `diffs` forward.
 */
export function reconstructStateAtCommit(
  commitsMap: Record<string, CommitEntry> | undefined,
  targetCommitId: string,
  fallbacks?: {
    planBase?: PlanSeed | null;
    curriculum?: CurriculumTree;
  }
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

  // Recover the exact static fallbacks (plan/base & curriculum) as they stood at `snapIdx`
  // by rewinding all commits from HEAD down to `snapIdx + 1`.
  const staticAtSnap: { plan?: { base?: PlanSeed | null }; curriculum?: CurriculumTree } = {
    plan: {
      base: fallbacks?.planBase
        ? (JSON.parse(JSON.stringify(fallbacks.planBase)) as PlanSeed)
        : null,
    },
    curriculum: fallbacks?.curriculum
      ? (JSON.parse(JSON.stringify(fallbacks.curriculum)) as CurriculumTree)
      : {},
  };

  for (let i = sorted.length - 1; i > snapIdx; i--) {
    const c = sorted[i]!;
    if (Array.isArray(c.diffs)) {
      for (let j = c.diffs.length - 1; j >= 0; j--) {
        const d = c.diffs[j]!;
        if (
          d.path === 'plan' ||
          d.path === 'plan/base' ||
          d.path.startsWith('plan/base/') ||
          d.path === 'curriculum' ||
          d.path.startsWith('curriculum/')
        ) {
          const clonedBefore =
            d.before !== undefined && d.before !== null
              ? JSON.parse(JSON.stringify(d.before))
              : d.before;
          setAtPath(staticAtSnap, d.path, clonedBefore);
        }
      }
    } else if (c.before) {
      for (const [path, val] of Object.entries(c.before)) {
        if (
          path === 'plan' ||
          path === 'plan/base' ||
          path.startsWith('plan/base/') ||
          path === 'curriculum' ||
          path.startsWith('curriculum/')
        ) {
          const clonedBefore =
            val !== undefined && val !== null ? JSON.parse(JSON.stringify(val)) : val;
          setAtPath(staticAtSnap, path, clonedBefore);
        }
      }
    }
  }

  if (state._omitStaticPlanBase) {
    const planObj = (state.plan as Record<string, unknown>) || {};
    planObj.base = staticAtSnap.plan?.base
      ? JSON.parse(JSON.stringify(staticAtSnap.plan.base))
      : null;
    state.plan = planObj;
  }
  delete state._omitStaticPlanBase;

  const a2zOverrides = state._a2zOverrides as
    | Record<string, { latestStatus?: string; notes?: string; tags?: string[] }>
    | undefined;
  delete state._a2zOverrides;

  if (a2zOverrides && staticAtSnap.curriculum) {
    const curr = (state.curriculum as CurriculumTree) || {};
    for (const [tid, t] of Object.entries(staticAtSnap.curriculum)) {
      if (t.source !== OFFICIAL_A2Z_SOURCE) continue;
      const hadExistingTopic = Boolean(curr[tid]);
      const mergedTopic = curr[tid]
        ? JSON.parse(JSON.stringify(curr[tid]))
        : { ...JSON.parse(JSON.stringify(t)), subtopics: {} };
      mergedTopic.subtopics = mergedTopic.subtopics || {};
      let addedTopicProblem = false;
      for (const [sid, s] of Object.entries(t.subtopics || {})) {
        const hadExistingSub = Boolean(mergedTopic.subtopics[sid]);
        const mergedSub = mergedTopic.subtopics[sid]
          ? mergedTopic.subtopics[sid]
          : { ...JSON.parse(JSON.stringify(s)), problems: {} };
        mergedSub.problems = mergedSub.problems || {};
        let addedSubProblem = false;
        for (const [pid, p] of Object.entries(s.problems || {})) {
          if (p.source === OFFICIAL_A2Z_SOURCE) {
            const ov = a2zOverrides[pid];
            if (!ov) continue;
            mergedSub.problems[pid] = {
              ...p,
              latestStatus: ov.latestStatus ?? p.latestStatus,
              ...(ov.notes !== undefined ? { notes: ov.notes } : {}),
              ...(ov.tags !== undefined ? { tags: ov.tags } : {}),
            };
            addedSubProblem = true;
            addedTopicProblem = true;
          }
        }
        if (hadExistingSub || addedSubProblem) {
          mergedTopic.subtopics[sid] = mergedSub;
        }
      }
      if (hadExistingTopic || addedTopicProblem) {
        curr[tid] = mergedTopic;
      }
    }
    state.curriculum = curr;
  }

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
