import { describe, expect, it } from 'vitest';
import {
  buildFullBackupRestorePatches,
  createEmptyDatabase,
  exportDatabaseJson,
  shouldShowSundayBackupReminder,
  validateBackupJson,
} from '../backup';
import { buildCommitUpdate } from '../commits';

describe('Phase A2: Backup restore parity (including commits & history) and Sunday reminder', () => {
  it('restores identical state including commits, history, and meta into a wiped DB', () => {
    let db = createEmptyDatabase();
    db.settings.profile = { name: 'Shabbir', passingYear: 2028 };
    const t0 = Date.UTC(2027, 0, 1, 10, 0, 0);

    const c1 = buildCommitUpdate(
      db,
      'Log Two Sum',
      {
        'sessions/s1': {
          type: 'problem',
          mode: 'manual',
          topicId: 't1',
          subtopicId: 's1',
          problemId: 'p1',
          problemName: 'Two Sum',
          status: 'Solved',
          startedAt: t0,
          durationSeconds: 900,
        },
        'history/s1/rev1': {
          type: 'problem',
          mode: 'manual',
          topicId: 't1',
          subtopicId: 's1',
          problemId: 'p1',
          problemName: 'Two Sum',
          status: 'Attempted',
          startedAt: t0,
          durationSeconds: 300,
          revisedAt: t0 + 1000,
        },
      },
      { nowMs: t0 + 2000 }
    );
    db = c1.nextDb;
    db.meta.lastBackupAt = t0 + 3000;

    const json = exportDatabaseJson(db, 'Shabbir');
    const parsed = validateBackupJson(JSON.parse(json));
    const { nextDb, rtdbPatches } = buildFullBackupRestorePatches(
      createEmptyDatabase(),
      parsed
    );

    expect(nextDb.sessions).toEqual(db.sessions);
    expect(nextDb.history).toEqual(db.history);
    expect(nextDb.commits).toEqual(db.commits);
    expect(nextDb.settings).toEqual(db.settings);
    expect(nextDb.meta.lastCommitDigest).toBe(db.meta.lastCommitDigest);
    expect(nextDb.meta.lastCommitSeq).toBe(db.meta.lastCommitSeq);

    // RTDB patches must target leaf commits/$cid and history/$sid/$revId (never root commits/)
    const commitPatchKeys = Object.keys(rtdbPatches).filter((k) =>
      k.startsWith('commits/')
    );
    expect(commitPatchKeys.length).toBe(1);
    const histPatchKeys = Object.keys(rtdbPatches).filter((k) =>
      k.startsWith('history/')
    );
    expect(histPatchKeys).toEqual(['history/s1/rev1']);
  });

  it('triggers Sunday backup reminder after 7+ days without backup', () => {
    const sunday = '2027-01-10';
    // Never backed up -> remind
    expect(shouldShowSundayBackupReminder(sunday, undefined)).toBe(true);
    // Backed up 6 days ago (Jan 4) -> no reminder
    expect(
      shouldShowSundayBackupReminder(sunday, Date.UTC(2027, 0, 4, 10, 0, 0))
    ).toBe(false);
    // Backed up 7 days ago (Jan 3) -> remind
    expect(
      shouldShowSundayBackupReminder(sunday, Date.UTC(2027, 0, 3, 10, 0, 0))
    ).toBe(true);
    // Non-Sunday -> never remind
    expect(shouldShowSundayBackupReminder('2027-01-11', undefined)).toBe(false);
  });
});
