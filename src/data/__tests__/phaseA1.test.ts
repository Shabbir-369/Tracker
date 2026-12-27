import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { PlanSeed } from '../../types/plan';
import { createEmptyDatabase, OFFICIAL_A2Z_SOURCE } from '../backup';
import {
  buildCommitUpdate,
  reconstructStateAtCommit,
  stripCommitsForLocalStorage,
} from '../commits';

function loadPlanSeed(): PlanSeed {
  return JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'plan-seed.json'), 'utf-8')
  ) as PlanSeed;
}

describe('Phase A1: Compact weekly snapshots, restore parity, and no localStorage commits', () => {
  it('snapshots at most weekly, omits static plan/base and A2Z catalogue from snapshots, and restores identical state', () => {
    const plan = loadPlanSeed();
    let db = createEmptyDatabase();
    db.plan.base = plan;

    // Seed 50 A2Z static problems + 1 custom problem
    const a2zProblems: Record<string, any> = {};
    for (let i = 1; i <= 50; i++) {
      a2zProblems[`a2z_${i}`] = {
        name: `A2Z Problem ${i}`,
        difficulty: 'Medium',
        link: `https://leetcode.com/problems/prob-${i}/`,
        youtubeUrl: `https://youtube.com/watch?v=${i}`,
        tags: ['array'],
        notes: '',
        order: i,
        officialOrder: i,
        source: OFFICIAL_A2Z_SOURCE,
        sourceId: i,
        latestStatus: 'Not Touched',
      };
    }
    db.curriculum = {
      tuf_01: {
        name: 'Arrays',
        order: 1,
        source: OFFICIAL_A2Z_SOURCE,
        subtopics: {
          tuf_01_medium: {
            name: 'Medium',
            order: 1,
            source: OFFICIAL_A2Z_SOURCE,
            problems: a2zProblems,
          },
        },
      },
      custom_t: {
        name: 'Custom Topic',
        order: 2,
        subtopics: {
          custom_s: {
            name: 'Sub',
            order: 1,
            problems: {
              cust_p1: {
                name: 'My Custom Problem',
                difficulty: 'Hard',
                link: 'https://example.com',
                order: 1,
                latestStatus: 'Solved',
              },
            },
          },
        },
      },
    };

    const t0 = Date.UTC(2027, 0, 1, 10, 0, 0);
    // Commit #1 (baseline) -> compact snapshot excludes plan.base and static A2Z metadata
    const c1 = buildCommitUpdate(
      db,
      'Baseline',
      {},
      { nowMs: t0, forceSnapshot: true }
    );
    db = c1.nextDb;
    expect(c1.commitEntry.snapshot).toBeDefined();
    const snapJson = JSON.stringify(c1.commitEntry.snapshot);
    expect(snapJson.length).toBeLessThan(15_000);
    expect(snapJson).not.toContain('Moonstone fest');
    expect(snapJson).not.toContain('youtube.com/watch?v=50');

    // Commits #2..#12 within same week (day +1..+5) MUST NOT emit snapshots (even past seq 10!)
    for (let i = 2; i <= 12; i++) {
      const ci = buildCommitUpdate(
        db,
        `Solve #${i}`,
        {
          [`sessions/s_${i}`]: {
            type: 'problem',
            mode: 'manual',
            topicId: 'tuf_01',
            subtopicId: 'tuf_01_medium',
            problemId: `a2z_${i}`,
            problemName: `A2Z Problem ${i}`,
            status: 'Solved',
            startedAt: t0 + i * 3600_000,
            durationSeconds: 900,
          },
          [`curriculum/tuf_01/subtopics/tuf_01_medium/problems/a2z_${i}/latestStatus`]:
            'Solved',
        },
        { nowMs: t0 + (i % 5) * 86_400_000 + i * 1000 }
      );
      db = ci.nextDb;
      expect(ci.commitEntry.snapshot).toBeUndefined();
    }

    const commit5Id = Object.keys(db.commits || {}).find((id) =>
      id.startsWith('c_00005_')
    )!;

    // Day +8 Commit #13 -> >= 7 days since t0 -> emits weekly compact snapshot
    const tWeek2 = t0 + 8 * 86_400_000;
    const c13 = buildCommitUpdate(
      db,
      'Week 2 solve',
      {
        'sessions/s_13': {
          type: 'problem',
          mode: 'manual',
          topicId: 'tuf_01',
          subtopicId: 'tuf_01_medium',
          problemId: 'a2z_13',
          problemName: 'A2Z Problem 13',
          status: 'Solved',
          startedAt: tWeek2,
          durationSeconds: 900,
        },
      },
      { nowMs: tWeek2 }
    );
    db = c13.nextDb;
    expect(c13.commitEntry.snapshot).toBeDefined();
    expect(db.meta.lastSnapshotTime).toBe(tWeek2);

    // Reconstruct Commit #5 and verify plan.base, full A2Z problems, custom problem, and exact session/status state match!
    const restored5 = reconstructStateAtCommit(db.commits, commit5Id, {
      planBase: db.plan.base,
      curriculum: db.curriculum,
    }) as any;
    expect(restored5).not.toBeNull();
    expect(restored5.plan.base.title).toBe(plan.title);
    expect(Object.keys(restored5.sessions)).toHaveLength(4); // s_2..s_5
    expect(
      restored5.curriculum.tuf_01.subtopics.tuf_01_medium.problems.a2z_5.latestStatus
    ).toBe('Solved');
    expect(
      restored5.curriculum.tuf_01.subtopics.tuf_01_medium.problems.a2z_10.latestStatus
    ).toBe('Not Touched');
    expect(
      restored5.curriculum.tuf_01.subtopics.tuf_01_medium.problems.a2z_10.link
    ).toBe('https://leetcode.com/problems/prob-10/');
    expect(
      restored5.curriculum.custom_t.subtopics.custom_s.problems.cust_p1.name
    ).toBe('My Custom Problem');
  });

  it('stripCommitsForLocalStorage removes commits so localStorage never stores history', () => {
    const db0 = createEmptyDatabase();
    const { nextDb } = buildCommitUpdate(db0, 'Test commit', {
      'settings/profile': { name: 'Shabbir', passingYear: 2028 },
    });
    expect(Object.keys(nextDb.commits || {}).length).toBe(1);
    const stripped = stripCommitsForLocalStorage(nextDb);
    expect('commits' in stripped).toBe(false);
    expect(stripped.settings.profile?.name).toBe('Shabbir');
  });

  it('measures open-download size, daily commit growth, and 31 Aug 2027 projection well under Firebase free limits', () => {
    const plan = loadPlanSeed();
    let db = createEmptyDatabase();
    db.plan.base = plan;

    // Seed 455 official A2Z problems
    const probs: Record<string, any> = {};
    for (let i = 1; i <= 455; i++) {
      probs[`a2z_${i}`] = {
        name: `Problem ${i}`,
        difficulty: i % 3 === 0 ? 'Hard' : 'Medium',
        link: `https://leetcode.com/problems/p-${i}/`,
        youtubeUrl: `https://youtu.be/${i}`,
        tags: ['dsa'],
        notes: '',
        order: i,
        officialOrder: i,
        source: OFFICIAL_A2Z_SOURCE,
        sourceId: i,
        latestStatus: 'Not Touched',
      };
    }
    db.curriculum = {
      tuf_01: {
        name: 'Striver A2Z',
        order: 1,
        source: OFFICIAL_A2Z_SOURCE,
        subtopics: {
          tuf_01_medium: {
            name: 'All',
            order: 1,
            source: OFFICIAL_A2Z_SOURCE,
            problems: probs,
          },
        },
      },
    };

    const startMs = Date.UTC(2026, 11, 27, 10, 0, 0);
    // Simulate 10 days x 10 commits/day = 100 commits (compact diffs + weekly snapshot)
    let totalCommitBytes = 0;
    const commitsCreated: Record<string, any> = {};
    for (let day = 0; day < 10; day++) {
      for (let k = 0; k < 10; k++) {
        const ms = startMs + day * 86_400_000 + k * 600_000;
        const pid = `a2z_${((day * 10 + k) % 455) + 1}`;
        const sid = `s_${day}_${k}`;
        const res = buildCommitUpdate(
          db,
          `Log ${pid}`,
          {
            [`sessions/${sid}`]: {
              type: 'problem',
              mode: 'manual',
              topicId: 'tuf_01',
              subtopicId: 'tuf_01_medium',
              problemId: pid,
              problemName: `Problem ${day}_${k}`,
              status: 'Solved',
              startedAt: ms,
              durationSeconds: 900,
            },
            [`curriculum/tuf_01/subtopics/tuf_01_medium/problems/${pid}/latestStatus`]:
              'Solved',
          },
          { nowMs: ms }
        );
        db = res.nextDb;
        commitsCreated[res.commitEntry.id] = res.commitEntry;
        totalCommitBytes += Buffer.byteLength(JSON.stringify(res.commitEntry), 'utf8');
      }
    }

    // Open-download payload: 9 working keys ONLY (no commits/, no history/)
    const workingPayload = stripCommitsForLocalStorage(db);
    const openDownloadBytes = Buffer.byteLength(JSON.stringify(workingPayload), 'utf8');
    const bytesPerDay = Math.round(totalCommitBytes / 10);
    const projectedStorageAug31 = openDownloadBytes + bytesPerDay * 248; // Dec 27 -> Aug 31 = 248 days
    const monthlyOpenDownloads30d = openDownloadBytes * 90; // ~3 opens/day * 30 days

    console.log(
      `[A1 MEASURE] openDownloadBytes=${openDownloadBytes} bytesPerDay=${bytesPerDay} projectedStorageAug31=${projectedStorageAug31} monthlyOpenDownloads=${monthlyOpenDownloads30d}`
    );

    expect(openDownloadBytes).toBeLessThan(600_000); // ~350 KB (plan + 455 A2Z + working sessions)
    expect(bytesPerDay).toBeLessThan(30_000);
    expect(projectedStorageAug31).toBeLessThan(20_000_000); // < 20 MB vs 1 GB free limit
    expect(monthlyOpenDownloads30d).toBeLessThan(100_000_000); // < 100 MB vs 10 GB/mo free limit
  });
});
