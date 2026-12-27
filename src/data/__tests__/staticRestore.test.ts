import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PlanSeed } from '../../types/plan';
import type { CurriculumTree } from '../../types/curriculum';
import { createEmptyDatabase, OFFICIAL_A2Z_SOURCE } from '../backup';
import { buildCommitUpdate, reconstructStateAtCommit } from '../commits';

const planSeedV1 = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../../plan-seed.json'), 'utf8')
) as PlanSeed;

function makeSampleA2Z(updatedAt: number, extraNewProblem = false): CurriculumTree {
  const problems: CurriculumTree[string]['subtopics'][string]['problems'] = {
    a2z_001: {
      name: updatedAt > 1000 ? 'Two Sum (Updated Title)' : 'Two Sum',
      difficulty: 'Easy',
      link: updatedAt > 1000 ? 'https://example.com/v2/two-sum' : 'https://example.com/v1/two-sum',
      youtubeUrl: '',
      tags: [],
      notes: '',
      order: 1,
      officialOrder: 1,
      source: OFFICIAL_A2Z_SOURCE,
      sourceId: 1,
      latestStatus: 'Not Touched',
      createdAt: 1000,
      updatedAt,
    },
    ...(updatedAt === 1000
      ? {
          a2z_002: {
            name: 'Removed in V2',
            difficulty: 'Easy',
            link: 'https://example.com/v1/removed',
            youtubeUrl: '',
            tags: [],
            notes: '',
            order: 2,
            officialOrder: 2,
            source: OFFICIAL_A2Z_SOURCE,
            sourceId: 2,
            latestStatus: 'Not Touched',
            createdAt: 1000,
            updatedAt: 1000,
          },
        }
      : {}),
    ...(extraNewProblem
      ? {
          a2z_999: {
            name: 'Brand New A2Z Problem',
            difficulty: 'Medium',
            link: 'https://example.com/v2/new',
            youtubeUrl: '',
            tags: [],
            notes: '',
            order: 3,
            officialOrder: 999,
            source: OFFICIAL_A2Z_SOURCE,
            sourceId: 999,
            latestStatus: 'Not Touched',
            createdAt: updatedAt,
            updatedAt,
          },
        }
      : {}),
  };

  return {
    tuf_01: {
      name: 'Arrays',
      order: 1,
      source: OFFICIAL_A2Z_SOURCE,
      createdAt: 1000,
      updatedAt,
      subtopics: {
        tuf_01_easy: {
          name: 'Easy',
          order: 1,
          source: OFFICIAL_A2Z_SOURCE,
          createdAt: 1000,
          updatedAt,
          problems,
        },
      },
    },
  };
}

describe('Restore old commit after static data changes', () => {
  it('restores the exact old plan.base and A2Z curriculum even after changed plan-seed.json import and A2Z re-sync', () => {
    const db0 = createEmptyDatabase();

    // Commit #1 (baseline snapshot): V1 plan + V1 A2Z curriculum
    const c1 = buildCommitUpdate(
      db0,
      'Import V1 plan and V1 A2Z',
      {
        'plan/base': planSeedV1,
        curriculum: makeSampleA2Z(1000, false),
      },
      { nowMs: 1000, forceSnapshot: true }
    );
    expect(c1.commitEntry.snapshot?._omitStaticPlanBase).toBe(true);
    expect(c1.commitEntry.snapshot?._a2zOverrides).toBeDefined();

    // Commit #2 (the commit we want to restore later): solve a2z_001
    const c2 = buildCommitUpdate(
      c1.nextDb,
      'Solve Two Sum',
      {
        'curriculum/tuf_01/subtopics/tuf_01_easy/problems/a2z_001/latestStatus': 'Solved',
        'sessions/s1': {
          type: 'problem',
          mode: 'manual',
          topicId: 'tuf_01',
          subtopicId: 'tuf_01_easy',
          problemId: 'a2z_001',
          problemName: 'Two Sum',
          status: 'Solved',
          startedAt: 2000,
          durationSeconds: 600,
        },
      },
      { nowMs: 2000 }
    );

    const exactStateAtC2 = JSON.parse(
      JSON.stringify({
        curriculum: c2.nextDb.curriculum,
        sessions: c2.nextDb.sessions,
        plan: c2.nextDb.plan,
        daily: c2.nextDb.daily,
        logs: c2.nextDb.logs,
        settings: c2.nextDb.settings,
      })
    );

    // Commit #3: import a changed plan-seed.json
    const planSeedV2: PlanSeed = {
      ...planSeedV1,
      title: 'Changed Plan Seed V2',
      monthlyTargets: planSeedV1.monthlyTargets.map((m, i) =>
        i === 0 ? { ...m, DSA: 999 } : m
      ),
    };
    const c3 = buildCommitUpdate(
      c2.nextDb,
      'Import placement plan (V2)',
      { 'plan/base': planSeedV2 },
      { nowMs: 3000 }
    );

    // Commit #4: run an updated A2Z sync (new problem a2z_999, updated title/updatedAt, removed a2z_002)
    const currV2 = makeSampleA2Z(4000, true);
    currV2.tuf_01!.subtopics.tuf_01_easy!.problems.a2z_001!.latestStatus = 'Solved';
    const c4 = buildCommitUpdate(
      c3.nextDb,
      'Sync official A2Z V2',
      { curriculum: currV2 },
      { nowMs: 4000 }
    );

    // Now restore Commit #2 using current HEAD db.plan.base & db.curriculum as fallbacks
    const restored = reconstructStateAtCommit(c4.nextDb.commits, c2.commitEntry.id, {
      planBase: c4.nextDb.plan.base,
      curriculum: c4.nextDb.curriculum,
    });

    expect(restored).toEqual(exactStateAtC2);
  });
});
