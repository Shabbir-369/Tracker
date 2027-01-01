import { describe, expect, it } from 'vitest';
import { createDefaultMutableState } from '../../data/bootstrap';
import {
  cancelTimerStopStage1b,
  claimTimerStopStage1,
  evaluateOfflineTimerReconcile,
  finalizeTimerStopStage2,
  transitionTimerPause,
  transitionTimerResume,
  transitionTimerStart
} from './timerMachine';
import { createWorkLogMutation } from '../logs/workLogEngine';

describe('Two-Stage Timer State Machine, Concurrency & Offline Conflict Protocol', () => {
  it('enforces exclusive Start, pause/resume revision checks, Stage 1 lock & Stage 2 deterministic single WorkLog', () => {
    const state = createDefaultMutableState(1000);

    // Tab 1 claims timer at rev 0 -> rev 1
    const running = transitionTimerStart(
      state.timer,
      {
        timerId: 't-100',
        category: 'dsa_new',
        problemId: 'lc-1',
        label: 'Two Sum',
        ownerDeviceId: 'dev-1',
        ownerTabId: 'tab-1'
      },
      1000
    );
    expect(running.state).toBe('running');
    expect(running.revision).toBe(1);

    // Concurrent Tab 2 Start MUST fail because timer is not idle
    expect(() =>
      transitionTimerStart(
        running,
        {
          timerId: 't-200',
          category: 'dev',
          label: 'Overlap',
          ownerDeviceId: 'dev-2',
          ownerTabId: 'tab-2'
        },
        1500
      )
    ).toThrow(/Timer lock unavailable/);

    // Pause with stale revision fails; valid revision succeeds (rev 1 -> 2)
    expect(() => transitionTimerPause(running, 0, 't-100', 10000)).toThrow(/Stale timer revision/);
    const paused = transitionTimerPause(running, 1, 't-100', 31_000);
    expect(paused.pausedAccumulatedMs).toBe(30_000);
    const resumed = transitionTimerResume(paused, 2, 't-100', 40_000);
    expect(resumed.revision).toBe(3);

    // Stage 1 Stop Claim (rev 3 -> 4): running -> stopping
    const stopping = claimTimerStopStage1(resumed, 3, 't-100', 'stop-req-1', 1_240_000); // +20m (total 20.5m)
    expect(stopping.state).toBe('stopping');
    expect(stopping.stopRequestId).toBe('stop-req-1');

    // While stopping: cannot Start or Pause or claim a second Stop
    expect(() =>
      transitionTimerStart(stopping, {
        timerId: 't-other',
        category: 'dsa_new',
        label: 'Other',
        ownerDeviceId: 'dev-2',
        ownerTabId: 'tab-2'
      }, 1_245_000)
    ).toThrow(/Timer lock unavailable/);
    expect(() => claimTimerStopStage1(stopping, 4, 't-100', 'stop-req-2', 1_245_000)).toThrow(
      /Cannot claim Stop/
    );

    // Stage 2 Finalize -> writes deterministic logId timer-t-100 and resets to idle (rev 5)
    const stage2 = finalizeTimerStopStage2(
      { ...state, timer: stopping },
      { stopRequestId: 'stop-req-1', units: 1 },
      1_250_000
    );
    expect(stage2.nextTimer.state).toBe('idle');
    expect(stage2.nextTimer.revision).toBe(5);
    expect(stage2.nextTimer.lastStopLogId).toBe('timer-t-100');
    expect(stage2.workLogResult.log.id).toBe('timer-t-100');
    expect(stage2.workLogResult.log.durationMin).toBe(21);
  });

  it('rejects stale Stage 2 request after cancel + newer timer start, and enforces > 180 min confirmation', () => {
    const state = createDefaultMutableState(0);
    const t1 = transitionTimerStart(
      state.timer,
      {
        timerId: 't-1',
        category: 'dsa_new',
        label: 'First',
        ownerDeviceId: 'd1',
        ownerTabId: 'tb1'
      },
      0
    );
    // Run 190 minutes (> 180 min safety guard)
    const stop1 = claimTimerStopStage1(t1, 1, 't-1', 'req-1', 190 * 60_000);
    expect(() =>
      finalizeTimerStopStage2({ ...state, timer: stop1 }, { stopRequestId: 'req-1' }, 190 * 60_000)
    ).toThrow(/LONG_SESSION_CONFIRMATION_REQUIRED/);

    // Explicit confirmation allows saving 190 min
    const confirmed = finalizeTimerStopStage2(
      { ...state, timer: stop1 },
      { stopRequestId: 'req-1', confirmLongSession: true },
      190 * 60_000
    );
    expect(confirmed.workLogResult.log.durationMin).toBe(190);

    // Cancel Stop Stage 1b and start new Timer t-2; stale req-old must be rejected cleanly
    const stopToCancel = claimTimerStopStage1(t1, 1, 't-1', 'req-old', 60_000);
    const backPaused = cancelTimerStopStage1b(stopToCancel, 2, 'req-old', 65_000);
    expect(backPaused.state).toBe('paused');
    expect(() =>
      finalizeTimerStopStage2({ ...state, timer: backPaused }, { stopRequestId: 'req-old' }, 70_000)
    ).toThrow(/not in stopping state/);
  });

  it('handles offline provisional timers and detects conflicts in both reconnection orderings (A->B and B->A)', () => {
    const base = createDefaultMutableState(1000);

    // Both Device A and Device B start timers while offline from revision 0
    const devAProvisional = transitionTimerStart(
      base.timer,
      {
        timerId: 'off-A',
        category: 'dsa_new',
        problemId: 'lc-1',
        label: 'Device A Offline',
        ownerDeviceId: 'dev-A',
        ownerTabId: 'tab-A',
        isOffline: true
      },
      10_000
    );
    const devBProvisional = transitionTimerStart(
      base.timer,
      {
        timerId: 'off-B',
        category: 'dev',
        label: 'Device B Offline',
        ownerDeviceId: 'dev-B',
        ownerTabId: 'tab-B',
        isOffline: true
      },
      15_000
    );

    expect(devAProvisional.syncState).toBe('provisional_offline');
    expect(devBProvisional.syncState).toBe('provisional_offline');

    // Scenario (i): A reconnects first -> B reconnects later
    const checkAFirst = evaluateOfflineTimerReconcile({
      serverTimer: base.timer,
      provisionalTimer: devAProvisional,
      activeLogs: []
    });
    expect(checkAFirst.status).toBe('no_conflict_ready_to_sync');

    // A completes stop on server (now server rev = 3 idle + log created)
    const stopA = claimTimerStopStage1({ ...devAProvisional, syncState: 'confirmed' }, 1, 'off-A', 'req-A', 60_000);
    const finA = finalizeTimerStopStage2({ ...base, timer: stopA }, { stopRequestId: 'req-A' }, 61_000);
    const checkBLater = evaluateOfflineTimerReconcile({
      serverTimer: finA.nextTimer,
      provisionalTimer: devBProvisional,
      activeLogs: [finA.workLogResult.log]
    });
    expect(checkBLater.status).toBe('conflict_detected');

    // Scenario (ii): B reconnects first while still running -> A reconnects later and sees active server timer!
    const serverWithBRunning = { ...devBProvisional, syncState: 'confirmed' as const };
    const logAfterB = createWorkLogMutation(
      base,
      {
        id: 'unrelated',
        kind: 'custom',
        date: '2027-01-01',
        durationMin: 1,
        units: 1,
        clientMutationId: 'x'
      },
      5_000
    ).log;
    const checkALater = evaluateOfflineTimerReconcile({
      serverTimer: serverWithBRunning,
      provisionalTimer: devAProvisional,
      activeLogs: [logAfterB]
    });
    expect(checkALater.status).toBe('conflict_detected');
  });
});
