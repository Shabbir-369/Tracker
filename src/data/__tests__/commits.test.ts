import { describe, expect, it } from 'vitest';
import { createEmptyDatabase } from '../backup';
import {
  buildCommitUpdate,
  computeStateDigest,
  reconstructStateAtCommit,
} from '../commits';

describe('Immutable commits engine', () => {
  it('writes atomic commit entries with baseline snapshot and reconstructs past states', () => {
    const db0 = createEmptyDatabase();
    const c1 = buildCommitUpdate(
      db0,
      'First log',
      {
        'sessions/s1': {
          type: 'problem',
          mode: 'manual',
          topicId: 't1',
          subtopicId: 'sub1',
          problemId: 'p1',
          problemName: 'Two Sum',
          status: 'Solved',
          startedAt: 1798790400000,
          durationSeconds: 600,
        },
      },
      { nowMs: 1000, device: 'test' }
    );

    expect(c1.commitEntry.seq).toBe(1);
    expect(c1.commitEntry.snapshot).toBeDefined();
    expect(c1.rtdbPatches[`commits/${c1.commitEntry.id}`]).toBeDefined();

    const c2 = buildCommitUpdate(
      c1.nextDb,
      'Second log',
      {
        'sessions/s2': {
          type: 'problem',
          mode: 'manual',
          topicId: 't1',
          subtopicId: 'sub1',
          problemId: 'p2',
          problemName: 'Fizz Buzz',
          status: 'Solved',
          startedAt: 1798791400000,
          durationSeconds: 300,
        },
      },
      { nowMs: 2000, device: 'test' }
    );

    expect(c2.commitEntry.seq).toBe(2);
    expect(c2.commitEntry.snapshot).toBeUndefined();

    // Reconstruct state at commit 1 -> only s1 exists
    const state1 = reconstructStateAtCommit(c2.nextDb.commits, c1.commitEntry.id);
    expect(Object.keys((state1?.sessions as Record<string, unknown>) || {})).toEqual(['s1']);

    // Reconstruct state at commit 2 -> s1 and s2 exist
    const state2 = reconstructStateAtCommit(c2.nextDb.commits, c2.commitEntry.id);
    expect(Object.keys((state2?.sessions as Record<string, unknown>) || {})).toEqual([
      's1',
      's2',
    ]);
  });

  it('detects external edits via computeStateDigest', () => {
    const db0 = createEmptyDatabase();
    const c1 = buildCommitUpdate(db0, 'Baseline', {}, { nowMs: 1000, forceSnapshot: true });
    const savedDigest = c1.nextDb.meta.lastCommitDigest;
    expect(savedDigest).toBe(computeStateDigest(c1.nextDb));

    // Simulate external Firebase Console edit
    c1.nextDb.sessions.ext_1 = {
      type: 'study',
      mode: 'manual',
      topicId: 't',
      subtopicId: 's',
      startedAt: 1798790400000,
      durationSeconds: 300,
    };
    expect(computeStateDigest(c1.nextDb)).not.toBe(savedDigest);
  });

  it('strips undefined values and guarantees zero illegal RTDB keys in commitEntry', () => {
    const db0 = createEmptyDatabase();
    const res = buildCommitUpdate(db0, 'Skip task', {
      'daily/2027-01-01/tasks/t1': {
        taskId: 't1',
        status: 'skipped',
        reason: 'Travel',
        rescheduledTo: undefined,
        minutes: undefined,
      },
    });
    const serialized = JSON.stringify(res.rtdbPatches);
    expect(serialized).not.toContain('undefined');
    const taskPatch = res.rtdbPatches['daily/2027-01-01/tasks/t1'] as Record<
      string,
      unknown
    >;
    expect('rescheduledTo' in taskPatch).toBe(false);
    expect('minutes' in taskPatch).toBe(false);

    // Every nested key inside commitEntry must be legal in Firebase RTDB (no . # $ / [ ])
    const illegalKeys: string[] = [];
    const checkKeys = (obj: unknown) => {
      if (Array.isArray(obj)) {
        obj.forEach(checkKeys);
      } else if (obj && typeof obj === 'object') {
        for (const [k, v] of Object.entries(obj)) {
          if (/[.#$/[\]]/.test(k)) illegalKeys.push(k);
          checkKeys(v);
        }
      }
    };
    checkKeys(res.commitEntry);
    expect(illegalKeys).toEqual([]);
  });

  it('produces identical computeStateDigest before and after Firebase RTDB empty-object stripping', () => {
    const db0 = createEmptyDatabase();
    const c1 = buildCommitUpdate(db0, 'Daily log', {
      'daily/2027-01-01': {
        date: '2027-01-01',
        tasks: { t1: { taskId: 't1', status: 'done' } },
        minutesByArea: {},
      },
    });
    const savedDigest = c1.nextDb.meta.lastCommitDigest;
    // Simulate Firebase RTDB stripping empty objects (minutesByArea: {}, logs.sql: {}, etc.)
    const rtdbRoundTrip = JSON.parse(JSON.stringify(c1.nextDb));
    delete rtdbRoundTrip.daily['2027-01-01'].minutesByArea;
    rtdbRoundTrip.logs = {};
    rtdbRoundTrip.curriculum = undefined;
    expect(computeStateDigest(rtdbRoundTrip)).toBe(savedDigest);
  });
});
