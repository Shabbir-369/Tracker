import { describe, expect, it } from 'vitest';
import {
  buildRestoreChangedPaths,
  computeCommitReadableDiffs,
  reconstructStateAtCommit
} from './historyEngine';
import { createInitialAccountState, formatCommitId, formatSnapshotId, SCHEMA_VERSION } from '../../data/bootstrap';
import { createWorkLogMutation, revertWorkLogMutation } from '../logs/workLogEngine';
import { buildOutreachTemplates } from '../applications/templates';
import rulesJson from '../../../database.rules.json';

describe('History Engine — Leaf Diffs, Snapshot Replay & Forward-Safe Restore', () => {
  it('renders only changed leaf fields instead of full JSON blobs', () => {
    const base = createInitialAccountState(1000);
    const nextProfile = { ...base.profile, name: 'Shabbir Ezzy', updatedAtMs: 2000 };
    const diffs = computeCommitReadableDiffs({
      id: formatCommitId(2, 'prof'),
      seq: 2,
      timestampMs: 2000,
      deviceId: 'local-web',
      actionType: 'profile',
      summary: 'Update name',
      mutationId: 'mut-2',
      baseCommitId: base.meta.lastCommitId,
      changedPaths: {
        profile: { before: base.profile, after: nextProfile }
      }
    });

    expect(diffs).toEqual([
      { path: 'profile.name', before: '', after: 'Shabbir Ezzy' },
      { path: 'profile.updatedAtMs', before: 1000, after: 2000 }
    ]);
  });

  it('reconstructs past states accurately across snapshots, logs, undos, and reconciles projections on restore', () => {
    const state = createInitialAccountState(1000);

    // Commit 2: log LC 1
    const l1 = createWorkLogMutation(
      state,
      {
        id: 'log-1',
        kind: 'dsa_new',
        date: '2027-01-05',
        durationMin: 25,
        units: 1,
        problemId: 'lc-1',
        clientMutationId: 'mut-l1'
      },
      2000
    );
    const c2Id = formatCommitId(2, 'log1');
    state.logsByMonth = l1.nextLogsByMonth;
    state.dsaProblems = l1.nextDsaProblems;
    state.commits[c2Id] = {
      id: c2Id,
      seq: 2,
      timestampMs: 2000,
      deviceId: 'local-web',
      actionType: 'log',
      summary: 'Solve LC 1',
      mutationId: 'mut-l1',
      baseCommitId: state.meta.lastCommitId,
      changedPaths: l1.changedPaths
    };
    state.meta = {
      schemaVersion: SCHEMA_VERSION,
      commitCount: 2,
      lastCommitId: c2Id,
      lastMutationId: 'mut-l1'
    };

    // Add a periodic snapshot at commit 2 with a stale/tampered cachedStatusFromLogs on lc-1
    const snap2Id = formatSnapshotId(2, 'snap');
    state.snapshots[snap2Id] = {
      id: snap2Id,
      createdAtMs: 2000,
      commitId: c2Id,
      schemaVersion: SCHEMA_VERSION,
      payload: structuredClone({
        profile: state.profile,
        planOverrides: state.planOverrides,
        daily: state.daily,
        logsByMonth: state.logsByMonth,
        dsaProblems: {
          ...state.dsaProblems,
          'lc-1': { ...state.dsaProblems['lc-1']!, cachedStatusFromLogs: 'solved' }
        },
        applications: state.applications,
        timer: state.timer
      })
    };

    // Commit 3: revert LC 1
    const c3Id = formatCommitId(3, 'und1');
    const r1 = revertWorkLogMutation(state, '2027-01', 'log-1', c3Id, 3000);
    state.logsByMonth = r1.nextLogsByMonth;
    state.dsaProblems = r1.nextDsaProblems;
    state.commits[c3Id] = {
      id: c3Id,
      seq: 3,
      timestampMs: 3000,
      deviceId: 'local-web',
      actionType: 'undo',
      summary: 'Undo LC 1',
      mutationId: 'mut-u1',
      baseCommitId: c2Id,
      changedPaths: r1.changedPaths
    };
    state.meta = {
      schemaVersion: SCHEMA_VERSION,
      commitCount: 3,
      lastCommitId: c3Id,
      lastMutationId: 'mut-u1'
    };

    // Reconstruct at commit 1 (bootstrap) -> zero logs!
    const at1 = reconstructStateAtCommit(state, 'c-000001-boot0000', { reconcileProjections: true });
    expect(Object.keys(at1.logsByMonth)).toHaveLength(0);
    expect(Object.keys(at1.dsaProblems)).toHaveLength(0);

    // Reconstruct at commit 2 -> LC 1 active & solved!
    const at2 = reconstructStateAtCommit(state, c2Id, { reconcileProjections: true });
    expect(at2.logsByMonth['2027-01']?.['log-1']?.status).toBe('active');
    expect(at2.dsaProblems['lc-1']?.cachedStatusFromLogs).toBe('solved');

    // Reconstruct at commit 3 -> LC 1 reverted & projection reconciled to not_touched!
    const at3 = reconstructStateAtCommit(state, c3Id, { reconcileProjections: true });
    expect(at3.logsByMonth['2027-01']?.['log-1']?.status).toBe('reverted');
    expect(at3.dsaProblems['lc-1']?.cachedStatusFromLogs).toBe('not_touched');

    // Build restore changedPaths from commit 3 -> commit 2
    const restoreDiff = buildRestoreChangedPaths(at3, at2);
    expect(restoreDiff.logsByMonth).toBeDefined();
    expect(restoreDiff.dsaProblems).toBeDefined();
  });

  it('parameterizes outreach templates strictly with profile values and never hardcodes Movie', () => {
    const base = createInitialAccountState(1000, 'test', {
      name: 'Shabbir Ezzy',
      passingYear: 2028,
      institution: 'Medicaps University',
      course: 'B.Tech IT',
      offerTarget: '18 LPA'
    });
    const templates = buildOutreachTemplates(base.profile, 'Fallback Name', {
      id: 'app-1',
      company: 'Acme Corp',
      role: 'SDE Intern',
      stage: 'Applied',
      replyReceived: false,
      appliedAtDate: '2027-02-10',
      contactName: 'Priya',
      jobUrl: 'https://example.com/job',
      createdAtMs: 1000,
      updatedAtMs: 1000
    });

    expect(templates).toHaveLength(4);
    for (const tpl of templates) {
      expect(tpl.subject + tpl.body).toContain('Shabbir Ezzy');
      expect(tpl.subject + tpl.body).toContain('Acme Corp');
      expect(tpl.subject + tpl.body.toLowerCase()).not.toContain('movie');
      if (tpl.id !== 'follow_up') {
        expect(tpl.subject + tpl.body).toContain('2028');
      }
    }
  });

  it('validates database.rules.json draft structural invariants (append-only, no deletes, $other: false)', () => {
    const userRules = rulesJson.rules.users.$uid;
    expect(userRules.profile.$other['.validate']).toBe(false);
    expect(userRules.planOverrides.$other['.validate']).toBe(false);
    expect(userRules.daily.$date.tasks.$taskId.$other['.validate']).toBe(false);
    expect(userRules.logsByMonth.$ym.$logId['.write']).toContain('newData.exists()');
    expect(userRules.logsByMonth.$ym.$logId.$other['.validate']).toBe(false);
    expect(userRules.dsaProblems.$problemId.$other['.validate']).toBe(false);
    expect(userRules.applications.$appId.$other['.validate']).toBe(false);
    expect(userRules.timer.$other['.validate']).toBe(false);
    expect(userRules.commits.$commitId['.write']).toContain('!data.exists() && newData.exists()');
    expect(userRules.commits.$commitId.$other['.validate']).toBe(false);
    expect(userRules.snapshots.$snapId['.write']).toContain('!data.exists() && newData.exists()');
    expect(userRules.snapshots.$snapId.$other['.validate']).toBe(false);
    expect(userRules.meta.$other['.validate']).toBe(false);
  });
});
