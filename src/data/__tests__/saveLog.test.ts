import { describe, expect, it } from 'vitest';
import { createEmptyDatabase } from '../backup';
import { applySaveLog, applyUndoLog } from '../saveLog';
import {
  buildMergedCurriculumAndSessions,
  findDuplicateProblems,
} from '../../engine/dsa';

describe('saveLog, undoLog, and duplicate problem merger', () => {
  it('logs a DSA problem by problemId without creating a duplicate and supports undo', () => {
    const db = createEmptyDatabase();
    db.curriculum = {
      tuf_01: {
        name: 'Arrays',
        order: 1,
        source: 'tuf-a2z',
        subtopics: {
          tuf_01_easy: {
            name: 'Easy',
            order: 1,
            problems: {
              a2z_001: {
                name: 'Two Sum',
                difficulty: 'Easy',
                link: 'https://leetcode.com/problems/two-sum/',
                order: 1,
                source: 'tuf-a2z',
                latestStatus: 'Not Touched',
              },
            },
          },
        },
      },
    };

    const { nextDb, undo } = applySaveLog(db, {
      kind: 'dsa',
      problemId: 'a2z_001',
      problemName: 'Two Sum',
      status: 'Solved',
      durationSeconds: 1200,
    });

    // Did NOT create a Placement Plan duplicate
    expect(nextDb.curriculum.placement_plan).toBeUndefined();
    expect(
      nextDb.curriculum.tuf_01?.subtopics?.tuf_01_easy?.problems?.a2z_001?.latestStatus
    ).toBe('Solved');
    expect(Object.keys(nextDb.sessions).length).toBe(1);

    // Undo soft-deletes session and restores latestStatus
    const { nextDb: undone } = applyUndoLog(nextDb, undo);
    expect(undone.sessions[undo.sessionId!]?.deletedAt).toBeDefined();
    expect(
      undone.curriculum.tuf_01?.subtopics?.tuf_01_easy?.problems?.a2z_001?.latestStatus
    ).toBe('Not Touched');
  });

  it('logs development, recording (fillerWpm), and pull requests and supports undo', () => {
    const db = createEmptyDatabase();
    const devRes = applySaveLog(db, {
      kind: 'development',
      date: '2027-01-05',
      taskId: '2027-01-05_dev',
      module: 'React hooks',
      minutes: 60,
      featureShipped: 'Auth form',
    });
    expect(Object.keys(devRes.nextDb.logs.development).length).toBe(1);
    expect(devRes.nextDb.daily['2027-01-05']?.tasks['2027-01-05_dev']?.status).toBe('done');

    const recRes = applySaveLog(devRes.nextDb, {
      kind: 'recording',
      date: '2027-01-05',
      taskId: '2027-01-05_recording',
      fillerWpm: 6,
      oneFix: 'Pause instead of saying um',
    });
    expect(recRes.nextDb.daily['2027-01-05']?.recording?.fillerWpm).toBe(6);

    const prRes = applySaveLog(recRes.nextDb, {
      kind: 'pr',
      date: '2027-01-05',
      repo: 'placement-tracker',
      title: 'Fix timer slug',
      status: 'merged',
    });
    expect(Object.keys(prRes.nextDb.logs.prs).length).toBe(1);

    const { nextDb: undonePr } = applyUndoLog(prRes.nextDb, prRes.undo);
    expect(Object.keys(undonePr.logs.prs).length).toBe(0);
  });

  it('finds and merges duplicate problems without losing sessions', () => {
    const db = createEmptyDatabase();
    db.curriculum = {
      tuf_01: {
        name: 'Arrays',
        order: 1,
        source: 'tuf-a2z',
        subtopics: {
          tuf_01_easy: {
            name: 'Easy',
            order: 1,
            problems: {
              a2z_001: {
                name: 'Two Sum',
                difficulty: 'Easy',
                link: 'https://leetcode.com/problems/two-sum/',
                order: 1,
                source: 'tuf-a2z',
                latestStatus: 'Not Touched',
              },
            },
          },
        },
      },
      placement_plan: {
        name: 'Placement Plan',
        order: 2,
        source: 'placement-plan',
        subtopics: {
          placement_plan_extra: {
            name: 'Plan Additions',
            order: 1,
            problems: {
              pp_two_sum: {
                name: '1. Two Sum',
                difficulty: 'Medium',
                link: 'https://leetcode.com/problems/two-sum/',
                order: 1,
                source: 'placement-plan',
                latestStatus: 'Solved',
              },
            },
          },
        },
      },
    };
    db.sessions = {
      s_dup: {
        type: 'problem',
        mode: 'live',
        problemId: 'pp_two_sum',
        topicId: 'placement_plan',
        subtopicId: 'placement_plan_extra',
        problemName: '1. Two Sum',
        status: 'Solved',
        startedAt: 1798790400000,
        durationSeconds: 900,
      },
    };

    const dupes = findDuplicateProblems(db.curriculum, db.sessions);
    expect(dupes.length).toBe(1);
    expect(dupes[0]?.canonical.problemId).toBe('a2z_001');
    expect(dupes[0]?.affectedSessionCount).toBe(1);

    const merged = buildMergedCurriculumAndSessions(
      db.curriculum,
      db.sessions,
      dupes,
      db.settings.statusSemantics
    );
    expect(
      merged.curriculum.placement_plan?.subtopics?.placement_plan_extra?.problems?.pp_two_sum
    ).toBeUndefined();
    expect(merged.sessions.s_dup?.problemId).toBe('a2z_001');
    expect(
      merged.curriculum.tuf_01?.subtopics?.tuf_01_easy?.problems?.a2z_001?.latestStatus
    ).toBe('Solved');
  });
});
