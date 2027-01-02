import { describe, expect, it } from 'vitest';
import {
  buildHistoryList,
  buildRoadmapGroups,
  getCanonicalProblems,
  getDueRevisions,
  getStriverCatalogueProblems,
  recomputeProgressFromAttempts
} from './dsa';
import type { ProgressRecord } from './types';

describe('Step 4 — DSA Domain Helpers', () => {
  it('reuses canonical IDs when Striver sheet LeetCode slug matches roadmap (one progress record)', () => {
    const striver = getStriverCatalogueProblems();
    expect(striver).toHaveLength(474);
    const twoSum = striver.find((p) => p.url?.includes('/two-sum/'));
    expect(twoSum?.id).toBe('lc-1');
  });

  it('schedules Revise items after 3, 7, and 21 days and sooner (1 day) after failure', () => {
    const progress: Record<string, ProgressRecord> = {
      'lc-2235': {
        status: 'solved',
        firstSolvedDate: '2027-01-01',
        lastDate: '2027-01-01',
        attempts: 1,
        minutes: 20,
        updatedAt: 1
      },
      'lc-412': {
        status: 'solved',
        firstSolvedDate: '2027-01-01',
        lastDate: '2027-01-04',
        reSolveDates: ['2027-01-04'],
        attempts: 2,
        minutes: 35,
        updatedAt: 2
      },
      'lc-7': {
        status: 'solved',
        firstSolvedDate: '2027-01-01',
        lastDate: '2027-01-12',
        reSolveDates: ['2027-01-04', '2027-01-12'],
        attempts: 3,
        minutes: 50,
        updatedAt: 3
      },
      'lc-9': {
        status: 'attempted',
        firstSolvedDate: '2027-01-01',
        lastDate: '2027-01-10',
        attempts: 2,
        minutes: 25,
        updatedAt: 4
      },
      'lc-75': {
        status: 'attempted',
        lastDate: '2027-01-10',
        attempts: 1,
        minutes: 20,
        updatedAt: 5
      }
    };

    // On Jan 11: lc-9 (failed re-solve, first), lc-2235 (3d -> Jan 4 due), lc-412 (7d -> Jan 11 due),
    // lc-75 (never solved -> NOT in Revise!), lc-7 (21d -> Feb 2 NOT due)
    const dueJan11 = getDueRevisions(progress, {}, '2027-01-11');
    expect(dueJan11[0]?.problem.id).toBe('lc-9');
    const byId = new Map(dueJan11.map((d) => [d.problem.id, d]));
    expect(byId.get('lc-2235')?.reason).toBe('3d');
    expect(byId.get('lc-412')?.reason).toBe('7d');
    expect(byId.get('lc-9')?.reason).toBe('failure');
    expect(byId.has('lc-75')).toBe(false);
    expect(byId.has('lc-7')).toBe(false);

    // On Feb 2: lc-7 (21d after Jan 12) IS due
    const dueFeb2 = getDueRevisions(progress, {}, '2027-02-02');
    expect(dueFeb2.find((d) => d.problem.id === 'lc-7')?.reason).toBe('21d');
  });

  it('groups all 450 roadmap problems across Jan–Jul with solved counts', () => {
    const groups = buildRoadmapGroups({
      'lc-2235': { status: 'solved', firstSolvedDate: '2027-01-01', lastDate: '2027-01-01', attempts: 1, minutes: 20, updatedAt: 1 }
    });
    const total = groups.reduce((s, m) => s + m.total, 0);
    const solved = groups.reduce((s, m) => s + m.solved, 0);
    expect(total).toBe(450);
    expect(getCanonicalProblems()).toHaveLength(450);
    expect(solved).toBe(1);
  });

  it('builds attempt history and recomputes progress accurately when editing/removing attempts', () => {
    const rec = recomputeProgressFromAttempts([
      { id: 'a1', date: '2027-01-01', status: 'attempted', minutes: 20, mistake: 'overflow' },
      { id: 'a2', date: '2027-01-02', status: 'solved', minutes: 15, note: 'long' }
    ]);
    expect(rec?.status).toBe('solved');
    expect(rec?.firstSolvedDate).toBe('2027-01-02');
    expect(rec?.minutes).toBe(35);
    expect(rec?.attempts).toBe(2);

    const history = buildHistoryList({ 'lc-7': rec! }, {});
    expect(history).toHaveLength(2);
    expect(history[0]?.attemptId).toBe('a2');

    // Removing the solved attempt drops status back to attempted!
    const afterRemove = recomputeProgressFromAttempts([rec!.attemptLog![0]!]);
    expect(afterRemove?.status).toBe('attempted');
    expect(afterRemove?.firstSolvedDate).toBeUndefined();
    expect(recomputeProgressFromAttempts([])).toBeNull();
  });
});
