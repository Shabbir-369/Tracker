import { describe, expect, it } from 'vitest';
import { createEmptyDatabase } from '../backup';
import {
  buildCommitUpdate,
  mergeEditedCommitsPreservingSnapshots,
  stripSnapshotsForEditor,
} from '../commits';

describe('Phase A4: JSON editor strips snapshots and preserves them on save', () => {
  it('omits snapshot bodies for the editor and restores them when saving edited commits', () => {
    let db = createEmptyDatabase();
    const c1 = buildCommitUpdate(
      db,
      'Baseline',
      { 'settings/profile': { name: 'Shabbir', passingYear: 2028 } },
      { nowMs: 1000, forceSnapshot: true }
    );
    db = c1.nextDb;
    expect(db.commits?.[c1.commitEntry.id]?.snapshot).toBeDefined();

    const forEditor = stripSnapshotsForEditor(db.commits || {});
    expect(forEditor[c1.commitEntry.id]).toBeDefined();
    expect('snapshot' in forEditor[c1.commitEntry.id]!).toBe(false);
    expect(JSON.stringify(forEditor)).not.toContain('"snapshot"');

    // User edits message in textarea (without snapshot present)
    const edited = JSON.parse(JSON.stringify(forEditor));
    edited[c1.commitEntry.id].message = 'Baseline renamed';

    const merged = mergeEditedCommitsPreservingSnapshots(db.commits || {}, edited);
    expect(merged[c1.commitEntry.id]!.message).toBe('Baseline renamed');
    expect(merged[c1.commitEntry.id]!.snapshot).toEqual(c1.commitEntry.snapshot);
  });
});
