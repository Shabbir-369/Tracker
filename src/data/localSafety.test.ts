import { beforeEach, describe, expect, it } from 'vitest';
import { CorruptedLocalStorageError } from './StorageAdapter';
import { LocalFallbackAdapter, RESET_CONFIRMATION_PHRASE } from './LocalFallbackAdapter';
import { BOOTSTRAP_COMMIT_ID, createInitialAccountState } from './bootstrap';
import { createVersionedBackupJson } from '../domain/validation/schemas';

const KEY = 'tracker_2027_account_v1_user-safety';

describe('Part 1.1 & 1.3: Local Data Safety, Append-Only History & Recovery', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('provisions fresh account ONLY when storage is genuinely empty', async () => {
    const adapter = new LocalFallbackAdapter();
    expect(window.localStorage.getItem(KEY)).toBeNull();
    const state = await adapter.loadOrProvisionAccount('user-safety');
    expect(state.meta.lastCommitId).toBe(BOOTSTRAP_COMMIT_ID);
  });

  it('never replaces malformed JSON and preserves untouched raw bytes for export', async () => {
    const rawGarbage = '{ "profile": "broken_json...';
    window.localStorage.setItem(KEY, rawGarbage);

    const adapter = new LocalFallbackAdapter();
    await expect(adapter.loadOrProvisionAccount('user-safety')).rejects.toThrow(
      CorruptedLocalStorageError
    );

    expect(window.localStorage.getItem(KEY)).toBe(rawGarbage);
    expect(adapter.exportRawData('user-safety')).toBe(rawGarbage);
  });

  it('detects invalid schema and preserves original bytes', async () => {
    const badSchema = JSON.stringify({ profile: { passingYear: 1999 }, wrong: true });
    window.localStorage.setItem(KEY, badSchema);

    const adapter = new LocalFallbackAdapter();
    try {
      await adapter.loadOrProvisionAccount('user-safety');
      expect.fail('Expected CorruptedLocalStorageError');
    } catch (err) {
      expect(err).toBeInstanceOf(CorruptedLocalStorageError);
      expect((err as CorruptedLocalStorageError).errorType).toBe('invalid_schema');
    }
    expect(window.localStorage.getItem(KEY)).toBe(badSchema);
  });

  it('detects missing commit reference & inconsistent commitCount without wiping storage', async () => {
    const base = createInitialAccountState(1798761600000);
    base.meta.lastCommitId = 'c-000099-missing1';
    const broken = JSON.stringify(base);
    window.localStorage.setItem(KEY, broken);

    const adapter = new LocalFallbackAdapter();
    try {
      await adapter.loadOrProvisionAccount('user-safety');
      expect.fail('Expected CorruptedLocalStorageError');
    } catch (err) {
      expect(err).toBeInstanceOf(CorruptedLocalStorageError);
      expect((err as CorruptedLocalStorageError).errorType).toBe('missing_commit_ref');
    }
    expect(window.localStorage.getItem(KEY)).toBe(broken);

    const countMismatch = createInitialAccountState(1798761600000);
    countMismatch.meta.commitCount = 5;
    const brokenCount = JSON.stringify(countMismatch);
    window.localStorage.setItem(KEY, brokenCount);
    await expect(adapter.loadOrProvisionAccount('user-safety')).rejects.toThrow(
      CorruptedLocalStorageError
    );
    expect(window.localStorage.getItem(KEY)).toBe(brokenCount);
  });

  it('requires explicit confirmation before destructive reset and supports verified backup restore', async () => {
    window.localStorage.setItem(KEY, 'corrupt');
    const adapter = new LocalFallbackAdapter();

    await expect(adapter.confirmResetAccount('user-safety', 'wrong')).rejects.toThrow(
      RESET_CONFIRMATION_PHRASE
    );
    expect(window.localStorage.getItem(KEY)).toBe('corrupt');

    const validState = createInitialAccountState(1798761600000);
    validState.profile.name = 'Recovered Shabbir';
    const backupText = createVersionedBackupJson(validState);

    const restored = await adapter.recoverFromBackupJson('user-safety', backupText);
    expect(restored.profile.name).toBe('Recovered Shabbir');

    const afterReset = await adapter.confirmResetAccount(
      'user-safety',
      RESET_CONFIRMATION_PHRASE
    );
    expect(afterReset.profile.name).toBe('');
    expect(afterReset.meta.commitCount).toBe(1);
  });

  it('enforces append-only commits, sequence monotonicity, snapshot consistency & idempotent mutationId retries', async () => {
    const adapter = new LocalFallbackAdapter();
    const initial = await adapter.loadOrProvisionAccount('user-safety');

    const commit2 = {
      id: 'c-000002-prof1234',
      seq: 2,
      timestampMs: 1798761601000,
      deviceId: 'test',
      actionType: 'profile' as const,
      summary: 'Update name',
      mutationId: 'mut-000002-prof1234',
      baseCommitId: initial.meta.lastCommitId,
      changedPaths: {}
    };
    const next2 = {
      ...initial,
      profile: { ...initial.profile, name: 'Shabbir', updatedAtMs: 1798761601000 }
    };

    const saved = await adapter.commitMutation('user-safety', { nextState: next2, commit: commit2 });
    expect(saved.meta.commitCount).toBe(2);

    // Idempotent retry with identical mutationId must return existing confirmed state without error/duplicate
    const retried = await adapter.commitMutation('user-safety', {
      nextState: next2,
      commit: commit2
    });
    expect(retried.meta.commitCount).toBe(2);
    expect(Object.keys(retried.commits)).toHaveLength(2);

    // Overwriting existing commit ID with new mutationId must fail
    await expect(
      adapter.commitMutation('user-safety', {
        nextState: next2,
        commit: { ...commit2, mutationId: 'mut-other-9999' }
      })
    ).rejects.toThrow(/Append-only violation/);

    // Out-of-order seq must fail
    await expect(
      adapter.commitMutation('user-safety', {
        nextState: next2,
        commit: {
          ...commit2,
          id: 'c-000009-jump0000',
          seq: 9,
          mutationId: 'mut-jump-9'
        }
      })
    ).rejects.toThrow(/Commit sequence conflict/);
  });
});
