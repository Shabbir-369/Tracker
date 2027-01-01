import { beforeEach, describe, expect, it } from 'vitest';
import { CorruptedLocalStorageError } from './StorageAdapter';
import { LocalFallbackAdapter, RESET_CONFIRMATION_PHRASE } from './LocalFallbackAdapter';
import {
  BOOTSTRAP_COMMIT_ID,
  createInitialAccountState,
  formatCommitId,
  formatSnapshotId
} from './bootstrap';
import { createVersionedBackupJson, inspectStoredAccountRaw } from '../domain/validation/schemas';
import type { AccountState, CommitEntry } from '../domain/models';

const KEY = 'tracker_2027_account_v1_user-safety';

function makeValidChain(count = 2): AccountState {
  const s = createInitialAccountState(1798761600000);
  if (count >= 2) {
    const cid2 = formatCommitId(2, 'abcd1234');
    const c2: CommitEntry = {
      id: cid2,
      seq: 2,
      timestampMs: 1798761601000,
      deviceId: 'dev',
      actionType: 'profile',
      summary: 'Second',
      mutationId: 'mut-000002-abcd1234',
      baseCommitId: BOOTSTRAP_COMMIT_ID,
      changedPaths: {}
    };
    s.commits[cid2] = c2;
    s.meta.commitCount = 2;
    s.meta.lastCommitId = cid2;
    s.meta.lastMutationId = c2.mutationId;
  }
  if (count >= 3) {
    const cid3 = formatCommitId(3, 'efgh5678');
    const c3: CommitEntry = {
      id: cid3,
      seq: 3,
      timestampMs: 1798761602000,
      deviceId: 'dev',
      actionType: 'profile',
      summary: 'Third',
      mutationId: 'mut-000003-efgh5678',
      baseCommitId: s.meta.lastCommitId,
      changedPaths: {}
    };
    s.commits[cid3] = c3;
    s.meta.commitCount = 3;
    s.meta.lastCommitId = cid3;
    s.meta.lastMutationId = c3.mutationId;
  }
  return s;
}

describe('Part 1: Exhaustive Local Account Integrity & Non-Destructive Recovery', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('provisions fresh account ONLY when storage is genuinely empty', async () => {
    const adapter = new LocalFallbackAdapter();
    expect(window.localStorage.getItem(KEY)).toBeNull();
    const state = await adapter.loadOrProvisionAccount('user-safety');
    expect(state.meta.lastCommitId).toBe(BOOTSTRAP_COMMIT_ID);
  });

  it('rejects duplicate seq numbers, missing ancestors, wrong parent seq, ID-prefix mismatch, disconnected commits, cycles, bad terminal meta, duplicate mutationIds & orphaned snapshots', () => {
    // 1. Duplicate seq numbers
    const dupSeq = makeValidChain(2);
    dupSeq.commits[formatCommitId(2, 'abcd1234')]!.seq = 1;
    expect(inspectStoredAccountRaw(JSON.stringify(dupSeq)).status).toBe('corrupted');

    // 2. Missing ancestor
    const missingAnc = makeValidChain(2);
    missingAnc.commits[formatCommitId(2, 'abcd1234')]!.baseCommitId = 'c-000001-deadbeef';
    expect(inspectStoredAccountRaw(JSON.stringify(missingAnc)).status).toBe('corrupted');

    // 3. Incorrect parent sequence (commit 3 pointing to commit 1 directly)
    const wrongParentSeq = makeValidChain(3);
    wrongParentSeq.commits[formatCommitId(3, 'efgh5678')]!.baseCommitId = BOOTSTRAP_COMMIT_ID;
    expect(inspectStoredAccountRaw(JSON.stringify(wrongParentSeq)).status).toBe('corrupted');

    // 4. Commit ID numeric prefix disagrees with seq
    const badPrefix = makeValidChain(2);
    const badKey = formatCommitId(9, 'badprefx');
    badPrefix.commits[badKey] = {
      ...badPrefix.commits[formatCommitId(2, 'abcd1234')]!,
      id: badKey
    };
    delete badPrefix.commits[formatCommitId(2, 'abcd1234')];
    badPrefix.meta.lastCommitId = badKey;
    expect(inspectStoredAccountRaw(JSON.stringify(badPrefix)).status).toBe('corrupted');

    // 5. Disconnected commits / cycle (2 and 3 form cycle 2<->3, 1 isolated, count=3 -> rejected)
    const cycle = makeValidChain(3);
    const c2Id = formatCommitId(2, 'abcd1234');
    const c3Id = formatCommitId(3, 'efgh5678');
    cycle.commits[c2Id]!.baseCommitId = c3Id;
    expect(inspectStoredAccountRaw(JSON.stringify(cycle)).status).toBe('corrupted');

    // 6. Incorrect terminal meta.lastMutationId
    const badTermMut = makeValidChain(2);
    badTermMut.meta.lastMutationId = 'mut-wrong';
    expect(inspectStoredAccountRaw(JSON.stringify(badTermMut)).status).toBe('corrupted');

    // 7. Duplicate mutationId across distinct commits
    const dupMut = makeValidChain(2);
    dupMut.commits[c2Id]!.mutationId = dupMut.commits[BOOTSTRAP_COMMIT_ID]!.mutationId;
    dupMut.meta.lastMutationId = dupMut.commits[c2Id]!.mutationId;
    expect(inspectStoredAccountRaw(JSON.stringify(dupMut)).status).toBe('corrupted');

    // 8. Orphaned snapshot (references missing commit)
    const orphanSnap = makeValidChain(2);
    const badSnapId = formatSnapshotId(2, 'snap9999');
    orphanSnap.snapshots[badSnapId] = {
      id: badSnapId,
      createdAtMs: 1798761601000,
      commitId: 'c-000002-nonexist',
      schemaVersion: 1,
      payload: makeValidChain(2)
    };
    expect(inspectStoredAccountRaw(JSON.stringify(orphanSnap)).status).toBe('corrupted');

    // 9. Snapshot prefix seq vs target commit seq mismatch & schemaVersion mismatch
    const wrongSnapSeq = makeValidChain(2);
    const snapId3 = formatSnapshotId(3, 'snap3333');
    wrongSnapSeq.snapshots[snapId3] = {
      id: snapId3,
      createdAtMs: 1798761601000,
      commitId: c2Id,
      schemaVersion: 1,
      payload: makeValidChain(2)
    };
    expect(inspectStoredAccountRaw(JSON.stringify(wrongSnapSeq)).status).toBe('corrupted');
  });

  it('non-destructive recovery preserves raw bytes in separate archive even after confirmed restore and rejects unconfirmed/invalid restore', async () => {
    const rawGarbage = '{ "profile": "broken_original_user_data"';
    window.localStorage.setItem(KEY, rawGarbage);

    const adapter = new LocalFallbackAdapter();
    await expect(adapter.loadOrProvisionAccount('user-safety')).rejects.toThrow(
      CorruptedLocalStorageError
    );

    // Original bytes remain preserved in storage AND archived in recovery record
    expect(adapter.exportRawData('user-safety')).toBe(rawGarbage);
    expect(adapter.getPreservedRecoveryRecords('user-safety')).toHaveLength(1);
    expect(adapter.getPreservedRecoveryRecords('user-safety')[0]?.rawString).toBe(rawGarbage);

    // Invalid backup leaves both storage and recovery archive untouched
    await expect(
      adapter.recoverFromBackupJson('user-safety', '{invalid', true)
    ).rejects.toThrow(/valid JSON/);
    expect(window.localStorage.getItem(KEY)).toBe(rawGarbage);
    expect(adapter.getPreservedRecoveryRecords('user-safety')).toHaveLength(1);

    // Valid backup without confirmation leaves original data untouched (interrupted/unconfirmed recovery)
    const validState = makeValidChain(2);
    validState.profile.name = 'Restored Shabbir';
    const backupText = createVersionedBackupJson(validState);
    const preview = adapter.previewBackupRestoration('user-safety', backupText);
    expect(preview.incoming.commitCount).toBe(2);
    expect(preview.willArchiveExistingBytes).toBe(true);

    await expect(adapter.recoverFromBackupJson('user-safety', backupText, false)).rejects.toThrow(
      /Explicit user confirmation/
    );
    expect(window.localStorage.getItem(KEY)).toBe(rawGarbage);

    // Confirmed restoration restores backup cleanly AND STILL preserves original corrupted archive record
    const restored = await adapter.recoverFromBackupJson('user-safety', backupText, true);
    expect(restored.profile.name).toBe('Restored Shabbir');
    const archives = adapter.getPreservedRecoveryRecords('user-safety');
    expect(archives.some((r) => r.rawString === rawGarbage)).toBe(true);

    // Destructive reset requires exact phrase and archives previous state too
    await expect(adapter.confirmResetAccount('user-safety', 'wrong')).rejects.toThrow(
      RESET_CONFIRMATION_PHRASE
    );
    const fresh = await adapter.confirmResetAccount('user-safety', RESET_CONFIRMATION_PHRASE);
    expect(fresh.meta.commitCount).toBe(1);
    expect(adapter.getPreservedRecoveryRecords('user-safety').length).toBeGreaterThanOrEqual(2);
  });

  it('rejects conflicting mutationId payloads while deduplicating exact idempotent retries', async () => {
    const adapter = new LocalFallbackAdapter();
    const initial = await adapter.loadOrProvisionAccount('user-safety');

    const c2: CommitEntry = {
      id: 'c-000002-prof1234',
      seq: 2,
      timestampMs: 1798761601000,
      deviceId: 'test',
      actionType: 'profile',
      summary: 'Update name to A',
      mutationId: 'mut-fixed-1',
      baseCommitId: initial.meta.lastCommitId,
      changedPaths: { profile: { before: '', after: 'A' } }
    };
    const next2 = {
      ...initial,
      profile: { ...initial.profile, name: 'A', updatedAtMs: 1798761601000 }
    };

    const saved = await adapter.commitMutation('user-safety', { nextState: next2, commit: c2 });
    expect(saved.meta.commitCount).toBe(2);

    // Exact identical retry -> deduplicated cleanly
    const retried = await adapter.commitMutation('user-safety', { nextState: next2, commit: c2 });
    expect(retried.meta.commitCount).toBe(2);

    // Conflicting operation reusing same mutationId -> must FAIL loudly
    await expect(
      adapter.commitMutation('user-safety', {
        nextState: {
          ...saved,
          profile: { ...saved.profile, name: 'Different Name', updatedAtMs: 1798761602000 }
        },
        commit: {
          ...c2,
          id: 'c-000003-conf1234',
          seq: 3,
          baseCommitId: c2.id,
          summary: 'Update name to Different Name',
          changedPaths: { profile: { before: 'A', after: 'Different Name' } }
        }
      })
    ).rejects.toThrow(/Conflicting mutationId/);
  });
});
