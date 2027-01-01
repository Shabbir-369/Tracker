import { beforeEach, describe, expect, it } from 'vitest';
import {
  BOOTSTRAP_COMMIT_ID,
  BOOTSTRAP_MUTATION_ID,
  BOOTSTRAP_SNAPSHOT_ID,
  COMMIT_ID_REGEX,
  createInitialAccountState,
  resolveDisplayName
} from './bootstrap';
import { LocalFallbackAdapter } from './LocalFallbackAdapter';

describe('Gate A: Initial Account Provisioning & Bootstrap Consistency', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('provisions consistent bootstrap commit, snapshot, seq, baseCommitId, and meta', () => {
    const state = createInitialAccountState(1798761600000, 'test-device');

    expect(COMMIT_ID_REGEX.test(BOOTSTRAP_COMMIT_ID)).toBe(true);
    expect(state.meta).toEqual({
      schemaVersion: 1,
      commitCount: 1,
      lastCommitId: BOOTSTRAP_COMMIT_ID,
      lastMutationId: BOOTSTRAP_MUTATION_ID
    });

    const bootCommit = state.commits[BOOTSTRAP_COMMIT_ID];
    expect(bootCommit).toBeDefined();
    expect(bootCommit?.seq).toBe(1);
    expect(bootCommit?.baseCommitId).toBe('GENESIS');
    expect(bootCommit?.actionType).toBe('bootstrap');

    const bootSnap = state.snapshots[BOOTSTRAP_SNAPSHOT_ID];
    expect(bootSnap).toBeDefined();
    expect(bootSnap?.commitId).toBe(BOOTSTRAP_COMMIT_ID);
    expect(bootSnap?.payload.profile.passingYear).toBe(2028);
    expect(bootSnap?.payload.profile.timezone).toBe('Asia/Kolkata');
    expect(bootSnap?.payload.timer.state).toBe('idle');
    expect(bootSnap?.payload.timer.revision).toBe(0);
  });

  it('loads provisioned account idempotently across refreshes without duplicate bootstrap commits', async () => {
    const adapter = new LocalFallbackAdapter();

    const first = await adapter.loadOrProvisionAccount('user-a');
    expect(Object.keys(first.commits)).toEqual([BOOTSTRAP_COMMIT_ID]);
    expect(Object.keys(first.snapshots)).toEqual([BOOTSTRAP_SNAPSHOT_ID]);

    const second = await adapter.loadOrProvisionAccount('user-a');
    expect(second.meta.commitCount).toBe(1);
    expect(Object.keys(second.commits)).toEqual([BOOTSTRAP_COMMIT_ID]);
  });

  it('resolves display name from profile, falls back to Google displayName, and never hardcodes Movie', () => {
    expect(resolveDisplayName('Shabbir', 'Google User')).toBe('Shabbir');
    expect(resolveDisplayName('', 'Google Account Name')).toBe('Google Account Name');
    expect(resolveDisplayName('', '')).toBe('There');
    expect(resolveDisplayName(undefined, undefined)).not.toMatch(/movie/i);
  });
});
