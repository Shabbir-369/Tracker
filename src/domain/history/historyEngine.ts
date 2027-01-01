import type {
  AccountMutableState,
  AccountState,
  CommitEntry,
  SnapshotEntry
} from '../models';
import { reconcileDsaProjectionsFromLogs, getAllActiveLogs } from '../logs/workLogEngine';

export interface DiffEntryRow {
  path: string;
  before: unknown;
  after: unknown;
}

function deepClone<T>(value: T): T {
  return structuredClone(value);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Compute concise leaf-level before/after rows so History Inspector displays
 * only what actually changed instead of dumping unchanged JSON objects.
 */
export function computeLeafDiffs(before: unknown, after: unknown, prefix = ''): DiffEntryRow[] {
  if (Object.is(before, after)) return [];
  if (JSON.stringify(before) === JSON.stringify(after)) return [];

  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).sort();
    const rows: DiffEntryRow[] = [];
    for (const k of keys) {
      const nextPath = prefix ? `${prefix}.${k}` : k;
      rows.push(...computeLeafDiffs(before[k], after[k], nextPath));
    }
    return rows;
  }

  return [{ path: prefix || '(root)', before: before ?? null, after: after ?? null }];
}

/** Expand a commit's changedPaths map into clean leaf-level diffs. */
export function computeCommitReadableDiffs(commit: CommitEntry): DiffEntryRow[] {
  const rows: DiffEntryRow[] = [];
  for (const [path, pair] of Object.entries(commit.changedPaths)) {
    rows.push(...computeLeafDiffs(pair.before, pair.after, path.replace(/\//g, '.')));
  }
  return rows;
}

export function formatDiffValue(value: unknown): string {
  if (value === undefined || value === null) return '—';
  if (typeof value === 'string') return value === '' ? '""' : value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

/**
 * Apply a single path mutation (`changedPaths[path].after`) onto a cloned mutable state.
 */
function applyPathValue(state: AccountMutableState, rawPath: string, after: unknown): void {
  const parts = rawPath.split('/').filter(Boolean);
  if (parts.length === 0) return;

  const root = parts[0]!;

  if (parts.length === 1) {
    if (root === 'profile' && isPlainObject(after)) {
      state.profile = deepClone(after) as unknown as AccountMutableState['profile'];
    } else if (root === 'planOverrides' && isPlainObject(after)) {
      state.planOverrides = deepClone(after) as unknown as AccountMutableState['planOverrides'];
    } else if (root === 'timer' && isPlainObject(after)) {
      state.timer = deepClone(after) as unknown as AccountMutableState['timer'];
    } else if (root === 'daily' && isPlainObject(after)) {
      state.daily = deepClone(after) as unknown as AccountMutableState['daily'];
    } else if (root === 'logsByMonth' && isPlainObject(after)) {
      state.logsByMonth = deepClone(after) as unknown as AccountMutableState['logsByMonth'];
    } else if (root === 'dsaProblems' && isPlainObject(after)) {
      state.dsaProblems = deepClone(after) as unknown as AccountMutableState['dsaProblems'];
    } else if (root === 'applications' && isPlainObject(after)) {
      state.applications = deepClone(after) as unknown as AccountMutableState['applications'];
    }
    return;
  }

  // daily/{date}/tasks/{taskId}
  if (root === 'daily' && parts.length === 4 && parts[2] === 'tasks') {
    const date = parts[1]!;
    const taskId = parts[3]!;
    if (after === null || after === undefined) {
      if (state.daily[date]?.tasks) {
        delete state.daily[date].tasks[taskId];
        if (Object.keys(state.daily[date].tasks).length === 0) {
          delete state.daily[date];
        }
      }
    } else {
      const existingDay = state.daily[date] ?? { tasks: {} };
      state.daily[date] = {
        tasks: {
          ...existingDay.tasks,
          [taskId]: deepClone(after) as unknown as AccountMutableState['daily'][string]['tasks'][string]
        }
      };
    }
    return;
  }

  // logsByMonth/{ym}/{logId}
  if (root === 'logsByMonth' && parts.length === 3) {
    const ym = parts[1]!;
    const logId = parts[2]!;
    if (after === null || after === undefined) {
      if (state.logsByMonth[ym]) {
        delete state.logsByMonth[ym][logId];
        if (Object.keys(state.logsByMonth[ym]).length === 0) {
          delete state.logsByMonth[ym];
        }
      }
    } else {
      const existingMonth = state.logsByMonth[ym] ?? {};
      state.logsByMonth[ym] = {
        ...existingMonth,
        [logId]: deepClone(after) as unknown as AccountMutableState['logsByMonth'][string][string]
      };
    }
    return;
  }

  // dsaProblems/{problemId}
  if (root === 'dsaProblems' && parts.length === 2) {
    const pid = parts[1]!;
    if (after === null || after === undefined) {
      delete state.dsaProblems[pid];
    } else {
      state.dsaProblems[pid] = deepClone(after) as unknown as AccountMutableState['dsaProblems'][string];
    }
    return;
  }

  // applications/{appId}
  if (root === 'applications' && parts.length === 2) {
    const appId = parts[1]!;
    if (after === null || after === undefined) {
      delete state.applications[appId];
    } else {
      state.applications[appId] = deepClone(after) as unknown as AccountMutableState['applications'][string];
    }
    return;
  }

  // Generic nested object fallback (e.g. profile/course or planOverrides/blockedDates/2027-01-05)
  let cursor: Record<string, unknown> = state as unknown as Record<string, unknown>;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i]!;
    if (!isPlainObject(cursor[key])) {
      cursor[key] = {};
    }
    cursor = cursor[key] as Record<string, unknown>;
  }
  const leaf = parts[parts.length - 1]!;
  if (after === null || after === undefined) {
    delete cursor[leaf];
  } else {
    cursor[leaf] = deepClone(after);
  }
}

/**
 * Reconstruct exact mutable state at any historical commit ID using the nearest
 * snapshot at or before that commit's sequence number, then replaying changedPaths.
 * Reconciles derived DSA projections from authoritative active logs when requested.
 */
export function reconstructStateAtCommit(
  account: AccountState,
  targetCommitId: string,
  options: { reconcileProjections?: boolean; nowMs?: number } = {}
): AccountMutableState {
  const targetCommit = account.commits[targetCommitId];
  if (!targetCommit) {
    throw new Error(`Commit "${targetCommitId}" not found in history`);
  }

  const orderedCommits = Object.values(account.commits)
    .filter((c) => c.seq <= targetCommit.seq)
    .sort((a, b) => a.seq - b.seq);

  // Find latest valid snapshot anchored to a commit <= targetCommit.seq
  let bestSnapshot: { snap: SnapshotEntry; seq: number } | null = null;
  for (const snap of Object.values(account.snapshots)) {
    const anchor = account.commits[snap.commitId];
    if (!anchor || anchor.seq > targetCommit.seq) continue;
    if (!bestSnapshot || anchor.seq > bestSnapshot.seq) {
      bestSnapshot = { snap, seq: anchor.seq };
    }
  }

  if (!bestSnapshot) {
    throw new Error(`No baseline snapshot found at or before commit "${targetCommitId}"`);
  }

  const state: AccountMutableState = deepClone(bestSnapshot.snap.payload);

  for (const commit of orderedCommits) {
    if (commit.seq <= bestSnapshot.seq) continue;
    for (const [path, pair] of Object.entries(commit.changedPaths)) {
      applyPathValue(state, path, pair.after);
    }
  }

  if (options.reconcileProjections) {
    state.dsaProblems = reconcileDsaProjectionsFromLogs(
      getAllActiveLogs(state.logsByMonth),
      state.dsaProblems,
      options.nowMs ?? Date.now()
    );
  }

  return state;
}

/**
 * Build changedPaths for restoring currentMutableState -> targetMutableState cleanly.
 */
export function buildRestoreChangedPaths(
  before: AccountMutableState,
  after: AccountMutableState
): Record<string, { before: unknown; after: unknown }> {
  const keys: (keyof AccountMutableState)[] = [
    'profile',
    'planOverrides',
    'daily',
    'logsByMonth',
    'dsaProblems',
    'applications',
    'timer'
  ];
  const changed: Record<string, { before: unknown; after: unknown }> = {};
  for (const k of keys) {
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) {
      changed[k] = {
        before: deepClone(before[k]),
        after: deepClone(after[k])
      };
    }
  }
  return changed;
}
