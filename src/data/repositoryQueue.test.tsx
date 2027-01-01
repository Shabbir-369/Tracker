import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TrackerProvider, useTracker } from './Repository';
import { LocalFallbackAdapter } from './LocalFallbackAdapter';
import type { StorageAdapter, StorageCommitRequest } from './StorageAdapter';
import type { AccountState } from '../domain/models';
import { AppShellGate } from '../app/App';

function deferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function Harness({ onReady }: { onReady: (ctx: ReturnType<typeof useTracker>) => void }) {
  const ctx = useTracker();
  onReady(ctx);
  return (
    <div>
      <span data-testid="save-status">{ctx.saveStatus}</span>
      <span data-testid="pending">{ctx.pendingMutations}</span>
      <span data-testid="name">{ctx.account?.profile.name ?? ''}</span>
      <span data-testid="theme">{ctx.account?.profile.theme ?? ''}</span>
      <span data-testid="commits">{ctx.account?.meta.commitCount ?? 0}</span>
    </div>
  );
}

describe('Part 1.2: Serialised Repository Mutation Queue & Failure Recovery', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('serializes rapid profile edits + theme switch without losing updates or showing premature Saved', async () => {
    const inner = new LocalFallbackAdapter();
    const gates: ReturnType<typeof deferred<AccountState>>[] = [];

    const delayedAdapter: StorageAdapter = {
      mode: 'local',
      loadOrProvisionAccount: (uid) => inner.loadOrProvisionAccount(uid),
      exportAccountJson: (uid) => inner.exportAccountJson(uid),
      exportRawData: (uid) => inner.exportRawData(uid),
      getPreservedRecoveryRecords: (uid) => inner.getPreservedRecoveryRecords(uid),
      previewBackupRestoration: (uid, raw) => inner.previewBackupRestoration(uid, raw),
      recoverFromBackupJson: (uid, raw, c) => inner.recoverFromBackupJson(uid, raw, c),
      confirmResetAccount: (uid, c) => inner.confirmResetAccount(uid, c),
      async commitMutation(uid, req) {
        const g = deferred<AccountState>();
        gates.push(g);
        const res = await inner.commitMutation(uid, req);
        await g.promise.catch(() => {});
        return res;
      }
    };

    let ctx!: ReturnType<typeof useTracker>;
    render(
      <TrackerProvider adapter={delayedAdapter} uid="queue-test">
        <Harness onReady={(c) => { ctx = c; }} />
      </TrackerProvider>
    );

    await waitFor(() => expect(screen.getByTestId('commits')).toHaveTextContent('1'));

    // Fire 2 rapid profile edits + immediate theme toggle without awaiting between them
    let p1!: Promise<void>;
    let p2!: Promise<void>;
    let p3!: Promise<void>;
    act(() => {
      p1 = ctx.updateProfile({ name: 'Shabbir' }, 'Edit 1');
      p2 = ctx.updateProfile({ course: 'B.Tech IT' }, 'Edit 2');
      p3 = ctx.setTheme('dark');
    });

    // While queue is active, saveStatus MUST be saving (never saved!) and pending = 3
    await waitFor(() => expect(screen.getByTestId('pending')).toHaveTextContent('3'));
    expect(screen.getByTestId('save-status')).toHaveTextContent('saving');

    // Only commit #2 is currently in flight inside delayedAdapter!
    expect(gates).toHaveLength(1);
    await act(async () => {
      gates[0]!.resolve({} as AccountState);
      await p1;
    });

    await waitFor(() => expect(gates).toHaveLength(2));
    expect(screen.getByTestId('save-status')).toHaveTextContent('saving');
    await act(async () => {
      gates[1]!.resolve({} as AccountState);
      await p2;
    });

    await waitFor(() => expect(gates).toHaveLength(3));
    expect(screen.getByTestId('save-status')).toHaveTextContent('saving');
    await act(async () => {
      gates[2]!.resolve({} as AccountState);
      await p3;
    });

    await waitFor(() => expect(screen.getByTestId('save-status')).toHaveTextContent('saved'));
    expect(screen.getByTestId('pending')).toHaveTextContent('0');
    expect(screen.getByTestId('name')).toHaveTextContent('Shabbir');
    expect(screen.getByTestId('theme')).toHaveTextContent('dark');
    expect(screen.getByTestId('commits')).toHaveTextContent('4');

    const persisted = await inner.loadOrProvisionAccount('queue-test');
    expect(persisted.profile.name).toBe('Shabbir');
    expect(persisted.profile.course).toBe('B.Tech IT');
    expect(persisted.profile.theme).toBe('dark');
    expect(persisted.meta.commitCount).toBe(4);
  });

  it('recovers cleanly after a failed write and keeps last saved state intact', async () => {
    const inner = new LocalFallbackAdapter();
    let shouldFail = true;

    const flakyAdapter: StorageAdapter = {
      mode: 'local',
      loadOrProvisionAccount: (uid) => inner.loadOrProvisionAccount(uid),
      exportAccountJson: (uid) => inner.exportAccountJson(uid),
      exportRawData: (uid) => inner.exportRawData(uid),
      getPreservedRecoveryRecords: (uid) => inner.getPreservedRecoveryRecords(uid),
      previewBackupRestoration: (uid, raw) => inner.previewBackupRestoration(uid, raw),
      recoverFromBackupJson: (uid, raw, c) => inner.recoverFromBackupJson(uid, raw, c),
      confirmResetAccount: (uid, c) => inner.confirmResetAccount(uid, c),
      async commitMutation(uid, req: StorageCommitRequest) {
        if (shouldFail) {
          throw new Error('Simulated disk write failure');
        }
        return inner.commitMutation(uid, req);
      }
    };

    let ctx!: ReturnType<typeof useTracker>;
    render(
      <TrackerProvider adapter={flakyAdapter} uid="flaky-test">
        <Harness onReady={(c) => { ctx = c; }} />
      </TrackerProvider>
    );

    await waitFor(() => expect(screen.getByTestId('commits')).toHaveTextContent('1'));

    await act(async () => {
      await expect(ctx.updateProfile({ name: 'Failed Attempt' })).rejects.toThrow(
        'Simulated disk write failure'
      );
    });
    await waitFor(() => expect(screen.getByTestId('save-status')).toHaveTextContent('failed'));
    expect(screen.getByTestId('name')).toHaveTextContent('');
    expect(screen.getByTestId('commits')).toHaveTextContent('1');

    // Retry succeeds cleanly with sequential commit #2
    shouldFail = false;
    await act(async () => {
      await ctx.updateProfile({ name: 'Recovered Save' });
    });
    await waitFor(() => expect(screen.getByTestId('save-status')).toHaveTextContent('saved'));
    expect(screen.getByTestId('name')).toHaveTextContent('Recovered Save');
    expect(screen.getByTestId('commits')).toHaveTextContent('2');
  });

  it('prevents duplicate commits on repeated identical mutationId', async () => {
    let ctx!: ReturnType<typeof useTracker>;
    render(
      <TrackerProvider uid="idem-test">
        <Harness onReady={(c) => { ctx = c; }} />
      </TrackerProvider>
    );
    await waitFor(() => expect(screen.getByTestId('commits')).toHaveTextContent('1'));

    const fixedMutation = 'mut-idempotent-fixed-1';
    const applyFn = (current: AccountState, nowMs: number) => ({
      next: {
        ...current,
        profile: { ...current.profile, name: 'Once Only', updatedAtMs: nowMs }
      },
      changedPaths: { profile: { before: current.profile.name, after: 'Once Only' } }
    });

    await act(async () => {
      await Promise.all([
        ctx.commitChange('profile', 'Idempotent update', applyFn, { mutationId: fixedMutation }),
        ctx.commitChange('profile', 'Idempotent update', applyFn, { mutationId: fixedMutation })
      ]);
    });

    await waitFor(() => expect(screen.getByTestId('commits')).toHaveTextContent('2'));
    expect(screen.getByTestId('name')).toHaveTextContent('Once Only');
  });

  it('renders RecoveryScreen instead of wiping corrupted localStorage', async () => {
    window.localStorage.setItem('tracker_2027_account_v1_local-user', '{corrupt-json');

    render(
      <TrackerProvider>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <AppShellGate />
        </MemoryRouter>
      </TrackerProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Local Data Recovery Needed' })).toBeVisible();
    });
    expect(window.localStorage.getItem('tracker_2027_account_v1_local-user')).toBe('{corrupt-json');
  });

  it('handles reload while a pending mutation has not flushed vs after flush without corrupting history', async () => {
    const inner = new LocalFallbackAdapter();
    const writeGate = deferred<AccountState>();

    const holdingAdapter: StorageAdapter = {
      mode: 'local',
      loadOrProvisionAccount: (uid) => inner.loadOrProvisionAccount(uid),
      exportAccountJson: (uid) => inner.exportAccountJson(uid),
      exportRawData: (uid) => inner.exportRawData(uid),
      getPreservedRecoveryRecords: (uid) => inner.getPreservedRecoveryRecords(uid),
      previewBackupRestoration: (uid, raw) => inner.previewBackupRestoration(uid, raw),
      recoverFromBackupJson: (uid, raw, c) => inner.recoverFromBackupJson(uid, raw, c),
      confirmResetAccount: (uid, c) => inner.confirmResetAccount(uid, c),
      async commitMutation(uid, req) {
        // Hold before flushing to disk (simulating refresh/abort mid-flight before disk commit)
        await writeGate.promise;
        return inner.commitMutation(uid, req);
      }
    };

    let ctx!: ReturnType<typeof useTracker>;
    const view = render(
      <TrackerProvider adapter={holdingAdapter} uid="reload-midflight">
        <Harness onReady={(c) => { ctx = c; }} />
      </TrackerProvider>
    );

    await waitFor(() => expect(screen.getByTestId('commits')).toHaveTextContent('1'));

    let inFlightPromise!: Promise<void>;
    act(() => {
      inFlightPromise = ctx.updateProfile({ name: 'In-Flight User' });
    });

    await waitFor(() => expect(screen.getByTestId('save-status')).toHaveTextContent('saving'));
    // Unmount immediately (simulated browser refresh before adapter flushes!)
    view.unmount();

    // Persisted storage before flush must remain clean & uncorrupted at seq=1
    const preFlush = await inner.loadOrProvisionAccount('reload-midflight');
    expect(preFlush.meta.commitCount).toBe(1);
    expect(preFlush.profile.name).toBe('');

    // Now allow the flush to finish and remount fresh Provider
    writeGate.resolve({} as AccountState);
    await inFlightPromise;

    render(
      <TrackerProvider adapter={inner} uid="reload-midflight">
        <Harness onReady={() => {}} />
      </TrackerProvider>
    );
    await waitFor(() => expect(screen.getByTestId('commits')).toHaveTextContent('2'));
    expect(screen.getByTestId('name')).toHaveTextContent('In-Flight User');
  });

  it('rejects conflicting mutationId reuse across profile values, actionTypes, changedPaths, and direct adapter calls', async () => {
    const adapter = new LocalFallbackAdapter();
    let ctx!: ReturnType<typeof useTracker>;
    render(
      <TrackerProvider adapter={adapter} uid="conflict-test">
        <Harness onReady={(c) => { ctx = c; }} />
      </TrackerProvider>
    );
    await waitFor(() => expect(screen.getByTestId('commits')).toHaveTextContent('1'));

    const exactMut = 'mut-exact-retry-1';
    const exactApply = (current: AccountState, nowMs: number) => ({
      next: {
        ...current,
        profile: { ...current.profile, course: 'B.Tech CSE', updatedAtMs: nowMs }
      },
      changedPaths: {
        'profile/course': { before: current.profile.course, after: 'B.Tech CSE' }
      }
    });
    await act(async () => {
      await ctx.commitChange('profile', 'Set course', exactApply, { mutationId: exactMut });
      await ctx.commitChange('profile', 'Set course', exactApply, { mutationId: exactMut });
    });
    expect(screen.getByTestId('commits')).toHaveTextContent('2');

    // 1. Conflicting profile value with same mutationId -> rejects, commitCount stays 2
    await act(async () => {
      await expect(
        ctx.commitChange(
          'profile',
          'Set course',
          (current, nowMs) => ({
            next: {
              ...current,
              profile: { ...current.profile, course: 'M.Tech AI', updatedAtMs: nowMs }
            },
            changedPaths: {
              'profile/course': { before: 'B.Tech CSE', after: 'M.Tech AI' }
            }
          }),
          { mutationId: exactMut }
        )
      ).rejects.toThrow(/Conflicting mutationId/);
    });
    await waitFor(() => expect(screen.getByTestId('save-status')).toHaveTextContent('failed'));
    expect(screen.getByTestId('commits')).toHaveTextContent('2');

    // 2. Conflicting actionType with same mutationId -> rejects, commitCount stays 2
    await act(async () => {
      await expect(
        ctx.commitChange('edit_plan', 'Set course', exactApply, { mutationId: exactMut })
      ).rejects.toThrow(/Conflicting mutationId/);
    });
    expect(screen.getByTestId('commits')).toHaveTextContent('2');

    // 3. Conflicting changedPaths payload with same mutationId -> rejects, commitCount stays 2
    await act(async () => {
      await expect(
        ctx.commitChange(
          'profile',
          'Set course',
          (current, nowMs) => ({
            next: {
              ...current,
              profile: { ...current.profile, course: 'B.Tech CSE', updatedAtMs: nowMs }
            },
            changedPaths: {
              'profile/otherField': { before: 'x', after: 'y' }
            }
          }),
          { mutationId: exactMut }
        )
      ).rejects.toThrow(/Conflicting mutationId/);
    });
    expect(screen.getByTestId('commits')).toHaveTextContent('2');

    // 4. Adapter directly rejects conflicting payload with existing mutationId
    const latest = await adapter.loadOrProvisionAccount('conflict-test');
    await expect(
      adapter.commitMutation('conflict-test', {
        nextState: {
          ...latest,
          meta: { ...latest.meta, commitCount: 3, lastCommitId: 'c-000003-direct' }
        },
        commit: {
          id: 'c-000003-direct',
          seq: 3,
          timestampMs: Date.now(),
          deviceId: 'test',
          mutationId: exactMut,
          actionType: 'profile',
          summary: 'Set course',
          baseCommitId: latest.meta.lastCommitId,
          changedPaths: {
            'profile/course': { before: 'initial', after: 'Tampered Direct' }
          }
        }
      })
    ).rejects.toThrow(/Conflicting mutationId/);

    const finalState = await adapter.loadOrProvisionAccount('conflict-test');
    expect(finalState.meta.commitCount).toBe(2);
  });
});
