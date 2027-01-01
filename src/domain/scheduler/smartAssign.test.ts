import { describe, expect, it } from 'vitest';
import { CANONICAL_PLAN } from '../../plan';
import { createDefaultMutableState } from '../../data/bootstrap';
import { assignDailyTaskIntent, createWorkLogMutation } from '../logs/workLogEngine';
import { proposeSmartAssign } from './smartAssign';

describe('Deterministic Smart Assign Scheduler — Full Correctness Suite', () => {
  it('produces identical deterministic proposals given identical inputs and never mutates saved state', () => {
    const state = createDefaultMutableState(100);
    const snapshotBefore = JSON.stringify(state);

    const p1 = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-01-11',
      weekStartDate: '2027-01-11'
    });
    const p2 = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-01-11',
      weekStartDate: '2027-01-11'
    });

    expect(p1).toEqual(p2);
    expect(JSON.stringify(state)).toBe(snapshotBefore);
    expect(p1.capacityByDate['2027-01-17']?.baseBudgetMin).toBe(322); // Sunday 65% of 495m
  });

  it('deducts full-period completed WorkLogs when invoked midweek (Wed after Mon–Tue work)', () => {
    let state = createDefaultMutableState(100);
    // Week 2 is Jan 11..17, target DSA = 18. Complete 10 DSA problems on Mon Jan 11 & Tue Jan 12.
    for (let i = 0; i < 10; i++) {
      const res = createWorkLogMutation(
        state,
        {
          id: `wk2-log-${i}`,
          kind: 'dsa_new',
          date: i < 5 ? '2027-01-11' : '2027-01-12',
          durationMin: 25,
          units: 1,
          problemId: CANONICAL_PLAN.dsa.newProblems[23 + i]!.id,
          clientMutationId: `mw2-${i}`
        },
        100 + i
      );
      state = { ...state, logsByMonth: res.nextLogsByMonth };
    }

    // Invoke Smart Assign on Wed Jan 13 (midweek!)
    const midweekProposal = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-01-13',
      weekStartDate: '2027-01-11'
    });

    // Must schedule ONLY 8 remaining DSA units (18 - 10), never full 18, and never on past dates Jan 11/12!
    const allProposed = Object.values(midweekProposal.proposedByDate).flat();
    const dsaProposedUnits = allProposed
      .filter((t) => t.category === 'dsa_new')
      .reduce((acc, t) => acc + t.targetUnits, 0);
    expect(dsaProposedUnits).toBe(8);
    expect(midweekProposal.capacityByDate['2027-01-11']).toBeUndefined();
    expect(midweekProposal.capacityByDate['2027-01-12']).toBeUndefined();
  });

  it('handles Week 17 / May 1–2 overlap cleanly: blocks Dev on May 1–2 End-sem without applying MST 1/day', () => {
    const state = createDefaultMutableState(100);

    // Week 17 runs Apr 26 (Mon) .. May 2 (Sun). May 1–2 default to may_end_sem!
    const wk17 = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-04-26',
      weekStartDate: '2027-04-26'
    });

    expect(wk17.capacityByDate['2027-05-01']?.mode).toBe('may_end_sem');
    expect(wk17.capacityByDate['2027-05-02']?.mode).toBe('may_end_sem');
    expect((wk17.proposedByDate['2027-05-01'] ?? []).some((t) => t.category === 'dev')).toBe(false);
    expect((wk17.proposedByDate['2027-05-02'] ?? []).some((t) => t.category === 'dev')).toBe(false);

    // Pure May End-sem week (May 10–16): 5 DSA/week + 0 new Dev, NOT MST 1/day
    const mayOnly = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-05-10',
      weekStartDate: '2027-05-10'
    });
    const mayTasks = Object.values(mayOnly.proposedByDate).flat();
    expect(mayTasks.some((t) => t.category === 'dev')).toBe(false);
    const mayDsaUnits = mayTasks
      .filter((t) => t.category === 'dsa_new')
      .reduce((acc, t) => acc + t.targetUnits, 0);
    expect(mayDsaUnits).toBe(5);
    expect(mayTasks.find((t) => t.category === 'dsa_new')?.allocationOrigin).toBe(
      'generated_from_monthly'
    );

    // MST-1 week (Mar 1–7): 1 DSA/day
    const mst1 = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-03-01',
      weekStartDate: '2027-03-01'
    });
    const mstTasks = Object.values(mst1.proposedByDate).flat();
    expect(mstTasks.some((t) => t.category === 'dev')).toBe(false);
    expect(mstTasks.filter((t) => t.title.includes('MST1 Daily DSA'))).toHaveLength(5);
  });

  it('schedules Weekly SQL targets (Wk 5) and June/August Monthly targets including distinct 50 Aug re-solves', () => {
    const state = createDefaultMutableState(100);
    state.profile.internshipMode = true;

    // Week 5 (Feb 1-7): SQL target increases 0 -> 4
    const wk5 = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-02-01',
      weekStartDate: '2027-02-01'
    });
    const wk5Tasks = Object.values(wk5.proposedByDate).flat();
    expect(wk5Tasks.filter((t) => t.category === 'sql').reduce((a, b) => a + b.targetUnits, 0)).toBe(4);

    // August (Aug 2-8): generates labeled monthly slices for Aug timed re-solves (not new DSA)
    const aug = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-08-02',
      weekStartDate: '2027-08-02'
    });
    const augTasks = Object.values(aug.proposedByDate).flat();
    expect(augTasks.some((t) => t.category === 'dsa_resolve')).toBe(true);
    expect(augTasks.some((t) => t.category === 'dsa_new')).toBe(false);
    expect(augTasks.every((t) => t.allocationOrigin === 'generated_from_monthly')).toBe(true);
  });

  it('retains valid existing unlocked tasks without duplicating them and moves unlocked Dev out of MST exam days', () => {
    let state = createDefaultMutableState(100);

    // Retain an unlocked SQL task already placed on Tue Feb 2
    const ret = assignDailyTaskIntent(
      state.daily,
      '2027-02-02',
      {
        id: 'existing-unlocked-sql',
        sourcePlanRef: 'wk_5_sql',
        category: 'sql',
        title: 'User SQL Study',
        estimatedMin: 60,
        targetUnits: 4,
        priority: 'medium',
        locked: false,
        isCustom: false,
        allocationOrigin: 'manual'
      },
      100
    );
    state = { ...state, daily: ret.nextDaily };

    const wk5 = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-02-01',
      weekStartDate: '2027-02-01'
    });

    expect(wk5.existingUnlockedActions).toContainEqual(
      expect.objectContaining({
        taskId: 'existing-unlocked-sql',
        action: 'retained',
        targetDate: '2027-02-02'
      })
    );
    // Does NOT duplicate wk_5_sql in proposedByDate!
    const allProposed = Object.values(wk5.proposedByDate).flat();
    expect(allProposed.some((t) => t.sourcePlanRef === 'wk_5_sql')).toBe(false);

    // Test unlocked Dev task on MST-1 day (Mar 1) -> proposed move to Mar 8 or reported unplaced during Mar 1–7!
    let mstState = createDefaultMutableState(100);
    const badExamDev = assignDailyTaskIntent(
      mstState.daily,
      '2027-03-01',
      {
        id: 'unlocked-dev-mst',
        category: 'dev',
        title: 'Extra React Refactor',
        estimatedMin: 60,
        targetUnits: 1,
        priority: 'low',
        locked: false,
        isCustom: true,
        allocationOrigin: 'manual'
      },
      100
    );
    mstState = { ...mstState, daily: badExamDev.nextDaily };
    const mstProp = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state: mstState,
      todayIst: '2027-03-01',
      weekStartDate: '2027-03-01'
    });
    // Mar 1..7 are all mst1 (disallowing Dev), so it MUST NOT silently drop or schedule Dev on Mar 1..7
    expect(mstProp.unplacedRemainder.some((u) => u.sourcePlanRef === 'unlocked-dev-mst')).toBe(true);
    // Saved DB task remains untouched
    expect(mstState.daily['2027-03-01']?.tasks['unlocked-dev-mst']).toBeDefined();
  });

  it('never places a 120m task onto a 20m day and enforces task dependencies & Calm Restart strictly', () => {
    let state = createDefaultMutableState(100);
    // Shrink every weekday/weekend budget to 20 min except leaving Friday at 150m? No: shrink ALL days to 20m!
    state.profile.weekdayMinutes = 20;
    state.profile.weekendMinutes = 20;

    const strictCap = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-01-11',
      weekStartDate: '2027-01-11',
      extraCandidates: [
        {
          sourcePlanRef: 'indivisible-120m',
          category: 'custom',
          title: 'Full Mock Interview (120m)',
          estimatedMin: 120,
          targetUnits: 1,
          priority: 'high'
        }
      ]
    });

    // EVERY day in proposedByDate must have availableMin >= 0 (no silent overload!)
    for (const dayCap of Object.values(strictCap.capacityByDate)) {
      expect(dayCap.availableMin).toBeGreaterThanOrEqual(0);
    }
    const bigTask = strictCap.unplacedRemainder.find((u) => u.sourcePlanRef === 'indivisible-120m');
    expect(bigTask).toBeDefined();
    expect(bigTask?.reason).toContain('Requires 120m; max open day capacity is 20m');

    // Test priority ordering & strict dependency resolution with sufficient capacity
    let depState = createDefaultMutableState(100);
    depState.profile.weekdayMinutes = 360; // Enough room on Fri+Sat so extra tasks fit after Week 2 items
    depState.profile.weekendMinutes = 600;
    const hist = createWorkLogMutation(
      depState,
      {
        id: 'log-jan10',
        kind: 'dsa_new',
        date: '2027-01-10',
        durationMin: 25,
        units: 1,
        problemId: 'lc-1',
        clientMutationId: 'm1'
      },
      100
    );
    depState = { ...depState, logsByMonth: hist.nextLogsByMonth };

    const depProp = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state: depState,
      todayIst: '2027-01-14', // 3 missed days (Jan 11, 12, 13) -> Calm Restart!
      weekStartDate: '2027-01-11',
      extraCandidates: [
        {
          sourcePlanRef: 'prereq-design-theory',
          category: 'sys_design',
          title: 'Watch Design Lecture',
          estimatedMin: 60,
          targetUnits: 1,
          priority: 'low',
          preferredDayOfWeek: [5] // Prefers Friday Jan 15
        },
        {
          sourcePlanRef: 'code-design-after',
          category: 'sys_design',
          title: 'Code Design Exercise',
          estimatedMin: 60,
          targetUnits: 1,
          priority: 'high',
          preferredDayOfWeek: [4], // Prefers Thursday Jan 14, MUST wait until Friday+ after prereq!
          dependsOnRefs: ['prereq-design-theory']
        }
      ]
    });

    expect(depProp.isCalmRestart).toBe(true);
    expect(depProp.missedDaysCount).toBe(3);

    const allPlaced = Object.entries(depProp.proposedByDate).flatMap(([d, arr]) =>
      arr.map((t) => ({ d, ref: t.sourcePlanRef }))
    );
    const prereqPlacement = allPlaced.find((x) => x.ref === 'prereq-design-theory');
    const childPlacement = allPlaced.find((x) => x.ref === 'code-design-after');
    expect(prereqPlacement).toBeDefined();
    expect(childPlacement).toBeDefined();
    expect(childPlacement!.d >= prereqPlacement!.d).toBe(true);

    // If prerequisite exceeds day budget, dependent task is also reported unplaced rather than scheduled alone!
    const brokenDepProp = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state, // max 20m/day
      todayIst: '2027-01-11',
      weekStartDate: '2027-01-11',
      extraCandidates: [
        {
          sourcePlanRef: 'huge-prereq',
          category: 'custom',
          title: 'Huge Prereq',
          estimatedMin: 100,
          targetUnits: 1,
          priority: 'high'
        },
        {
          sourcePlanRef: 'small-child-of-huge',
          category: 'custom',
          title: 'Small Child',
          estimatedMin: 10,
          targetUnits: 1,
          priority: 'high',
          dependsOnRefs: ['huge-prereq']
        }
      ]
    });
    expect(brokenDepProp.unplacedRemainder.some((u) => u.sourcePlanRef === 'huge-prereq')).toBe(true);
    expect(
      brokenDepProp.unplacedRemainder.find((u) => u.sourcePlanRef === 'small-child-of-huge')?.reason
    ).toContain('Prerequisite "huge-prereq" could not be scheduled');
  });

  it('calculates per-day remaining capacity identically regardless of locked/unlocked insertion order and keeps locked overload visible', () => {
    const buildOrderState = (unlockedFirst: boolean) => {
      let s = createDefaultMutableState(100);
      // Seed prior-day activity on Sun Jan 10 + Week 2 daily recordings so no <=20m recording steals the 20m gap
      let seedState = s;
      const seedLog = createWorkLogMutation(
        seedState,
        {
          id: 'seed-jan10-cap',
          kind: 'custom',
          date: '2027-01-10',
          durationMin: 30,
          units: 1,
          clientMutationId: 'mut-seed-cap'
        },
        90
      );
      seedState = { ...seedState, logsByMonth: seedLog.nextLogsByMonth };
      for (let dIdx = 11; dIdx <= 17; dIdx++) {
        const recLog = createWorkLogMutation(
          seedState,
          {
            id: `seed-rec-jan${dIdx}`,
            kind: 'recording',
            date: `2027-01-${dIdx}`,
            durationMin: 10,
            units: 1,
            clientMutationId: `mut-seed-rec-${dIdx}`
          },
          91
        );
        seedState = { ...seedState, logsByMonth: recLog.nextLogsByMonth };
      }
      const aptLog = createWorkLogMutation(
        seedState,
        {
          id: 'seed-apt-wk2',
          kind: 'aptitude',
          date: '2027-01-11',
          durationMin: 30,
          units: 500,
          clientMutationId: 'mut-seed-apt-wk2'
        },
        92
      );
      seedState = { ...seedState, logsByMonth: aptLog.nextLogsByMonth };
      const appLog = createWorkLogMutation(
        seedState,
        {
          id: 'seed-app-wk2',
          kind: 'app_activity',
          date: '2027-01-11',
          durationMin: 30,
          units: 100,
          clientMutationId: 'mut-seed-app-wk2'
        },
        93
      );
      seedState = { ...seedState, logsByMonth: appLog.nextLogsByMonth };
      const resLog = createWorkLogMutation(
        seedState,
        {
          id: 'seed-resolve-wk2',
          kind: 'dsa_resolve',
          date: '2027-01-11',
          durationMin: 30,
          units: 5,
          clientMutationId: 'mut-seed-resolve-wk2'
        },
        94
      );
      seedState = { ...seedState, logsByMonth: resLog.nextLogsByMonth };
      s = seedState;

      // Set weekdayMinutes = 220, block Tue..Sun of Week 2 so Mon Jan 11 capacity stays isolated
      s.profile.weekdayMinutes = 220;
      s.profile.weekendMinutes = 220;
      s.planOverrides.blockedDates = {
        '2027-01-12': { reason: 'busy', blockedAtMs: 100 },
        '2027-01-13': { reason: 'busy', blockedAtMs: 100 },
        '2027-01-14': { reason: 'busy', blockedAtMs: 100 },
        '2027-01-15': { reason: 'busy', blockedAtMs: 100 },
        '2027-01-16': { reason: 'busy', blockedAtMs: 100 },
        '2027-01-17': { reason: 'busy', blockedAtMs: 100 }
      };

      const unlockedTask = {
        id: 't-unlocked-100',
        category: 'custom' as const,
        title: 'Unlocked 100m',
        estimatedMin: 100,
        targetUnits: 1,
        priority: 'medium' as const,
        locked: false,
        isCustom: true,
        allocationOrigin: 'manual' as const
      };
      const lockedTask = {
        id: 't-locked-100',
        category: 'custom' as const,
        title: 'Locked 100m',
        estimatedMin: 100,
        targetUnits: 1,
        priority: 'high' as const,
        locked: true,
        isCustom: true,
        allocationOrigin: 'manual' as const
      };

      const first = unlockedFirst ? unlockedTask : lockedTask;
      const second = unlockedFirst ? lockedTask : unlockedTask;
      const r1 = assignDailyTaskIntent(s.daily, '2027-01-11', first, 100);
      const r2 = assignDailyTaskIntent(r1.nextDaily, '2027-01-11', second, 110);
      s = { ...s, daily: r2.nextDaily };
      return s;
    };

    const pOrderA = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state: buildOrderState(true), // unlocked 100m then locked 100m
      todayIst: '2027-01-11',
      weekStartDate: '2027-01-11'
    });
    const pOrderB = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state: buildOrderState(false), // locked 100m then unlocked 100m
      todayIst: '2027-01-11',
      weekStartDate: '2027-01-11'
    });

    expect(pOrderA.capacityByDate['2027-01-11']).toEqual(pOrderB.capacityByDate['2027-01-11']);
    expect(pOrderA.capacityByDate['2027-01-11']?.lockedUsedMin).toBe(100);
    expect(pOrderA.capacityByDate['2027-01-11']?.retainedUnlockedMin).toBe(100);
    expect(pOrderA.capacityByDate['2027-01-11']?.availableMin).toBe(20);
    expect(pOrderB.capacityByDate['2027-01-11']?.availableMin).toBe(20);

    // Verify overload from locked tasks remains visible when unlocked task was inserted BEFORE locked task
    let overloadState = createDefaultMutableState(100);
    const seedOv = createWorkLogMutation(
      overloadState,
      {
        id: 'seed-jan10-ov',
        kind: 'custom',
        date: '2027-01-10',
        durationMin: 30,
        units: 1,
        clientMutationId: 'mut-seed-ov'
      },
      90
    );
    overloadState = { ...overloadState, logsByMonth: seedOv.nextLogsByMonth };
    overloadState.profile.weekdayMinutes = 220;
    const o1 = assignDailyTaskIntent(
      overloadState.daily,
      '2027-01-11',
      {
        id: 'u-first',
        category: 'custom',
        title: 'Unlocked First',
        estimatedMin: 100,
        targetUnits: 1,
        priority: 'medium',
        locked: false,
        isCustom: true,
        allocationOrigin: 'manual'
      },
      100
    );
    const o2 = assignDailyTaskIntent(
      o1.nextDaily,
      '2027-01-11',
      {
        id: 'l-overload',
        category: 'custom',
        title: 'Heavy Locked Task',
        estimatedMin: 250,
        targetUnits: 1,
        priority: 'high',
        locked: true,
        isCustom: true,
        allocationOrigin: 'manual'
      },
      110
    );
    overloadState = { ...overloadState, daily: o2.nextDaily };
    const overProp = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state: overloadState,
      todayIst: '2027-01-11',
      weekStartDate: '2027-01-11'
    });
    expect(overProp.capacityByDate['2027-01-11']?.lockedUsedMin).toBe(250);
    expect(overProp.capacityByDate['2027-01-11']?.retainedUnlockedMin).toBe(0);
    expect(overProp.capacityByDate['2027-01-11']?.availableMin).toBe(-30);
    expect(overProp.warnings.some((w) => w.includes('overloaded by 30 min'))).toBe(true);
  });

  it('keeps a partially allocated multi-unit prerequisite unsatisfied and blocks dependent tasks', () => {
    let state = createDefaultMutableState(100);
    const seedLog = createWorkLogMutation(
      state,
      {
        id: 'seed-jan10-part',
        kind: 'custom',
        date: '2027-01-10',
        durationMin: 30,
        units: 1,
        clientMutationId: 'mut-seed-part'
      },
      90
    );
    state = { ...state, logsByMonth: seedLog.nextLogsByMonth };
    state.profile.weekdayMinutes = 60;
    state.profile.weekendMinutes = 0;
    // Block Tue..Sun of Week 2 so Mon Jan 11 has 60m open -> 3-unit x 30m prereq places 2 units (60m), leaving 1 unplaced
    state.planOverrides.blockedDates = {
      '2027-01-12': { reason: 'busy', blockedAtMs: 100 },
      '2027-01-13': { reason: 'busy', blockedAtMs: 100 },
      '2027-01-14': { reason: 'busy', blockedAtMs: 100 },
      '2027-01-15': { reason: 'busy', blockedAtMs: 100 },
      '2027-01-16': { reason: 'busy', blockedAtMs: 100 },
      '2027-01-17': { reason: 'busy', blockedAtMs: 100 }
    };

    const prop = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-01-11',
      weekStartDate: '2027-01-11',
      extraCandidates: [
        {
          sourcePlanRef: 'multi-prereq-3u',
          category: 'custom',
          title: '3-Part Prerequisite',
          estimatedMin: 90,
          targetUnits: 3,
          priority: 'high'
        },
        {
          sourcePlanRef: 'dependent-on-partial',
          category: 'custom',
          title: 'Dependent Final Step',
          estimatedMin: 15,
          targetUnits: 1,
          priority: 'high',
          dependsOnRefs: ['multi-prereq-3u']
        }
      ]
    });

    const partialPlacement = (prop.proposedByDate['2027-01-11'] ?? []).find(
      (t) => t.sourcePlanRef === 'multi-prereq-3u'
    );
    expect(partialPlacement?.targetUnits).toBe(2);

    const partialUnplaced = prop.unplacedRemainder.find((u) => u.sourcePlanRef === 'multi-prereq-3u');
    expect(partialUnplaced?.units).toBe(1);

    // Dependent MUST NOT be scheduled anywhere and MUST appear in unplacedRemainder with prerequisite reason
    const allScheduledRefs = Object.values(prop.proposedByDate).flat().map((t) => t.sourcePlanRef);
    expect(allScheduledRefs).not.toContain('dependent-on-partial');
    const blockedChild = prop.unplacedRemainder.find((u) => u.sourcePlanRef === 'dependent-on-partial');
    expect(blockedChild).toBeDefined();
    expect(blockedChild?.reason).toContain('Prerequisite "multi-prereq-3u"');
  });

  it('counts relocated unlocked manual tasks without sourcePlanRef in category coverage for DSA, SQL, and Dev', () => {
    let state = createDefaultMutableState(100);
    state.profile.weekdayMinutes = 300;
    state.profile.weekendMinutes = 400;
    // Put manual unlocked DSA (3 units), SQL (1 unit), Dev (2 units) WITHOUT sourcePlanRef on blocked Monday 2027-01-04
    state.planOverrides.blockedDates = {
      '2027-01-04': { reason: 'College event', blockedAtMs: 100 }
    };

    const r1 = assignDailyTaskIntent(
      state.daily,
      '2027-01-04',
      {
        id: 'manual-reloc-dsa',
        category: 'dsa_new',
        title: 'Manual DSA Pack',
        estimatedMin: 90,
        targetUnits: 3,
        priority: 'high',
        locked: false,
        isCustom: false,
        allocationOrigin: 'manual'
      },
      100
    );
    const r2 = assignDailyTaskIntent(
      r1.nextDaily,
      '2027-01-04',
      {
        id: 'manual-reloc-sql',
        category: 'sql',
        title: 'Manual SQL Set',
        estimatedMin: 40,
        targetUnits: 1,
        priority: 'medium',
        locked: false,
        isCustom: false,
        allocationOrigin: 'manual'
      },
      110
    );
    const r3 = assignDailyTaskIntent(
      r2.nextDaily,
      '2027-01-04',
      {
        id: 'manual-reloc-dev',
        category: 'dev',
        title: 'Manual Dev Lectures',
        estimatedMin: 60,
        targetUnits: 2,
        priority: 'medium',
        locked: false,
        isCustom: false,
        allocationOrigin: 'manual'
      },
      120
    );
    state = { ...state, daily: r3.nextDaily };

    const prop = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-01-04',
      weekStartDate: '2027-01-04'
    });

    const allProposed = Object.values(prop.proposedByDate).flat();
    const totalUnitsFor = (cat: string) =>
      allProposed.filter((t) => t.category === cat).reduce((sum, t) => sum + t.targetUnits, 0);

    // Week 1 canonical targets (Jan 1-10): DSA new = 23, SQL = 1, Dev lectures = 9 (Lectures 1-9)
    expect(totalUnitsFor('dsa_new')).toBe(23);
    expect(totalUnitsFor('sql')).toBe(1);
    expect(totalUnitsFor('dev')).toBe(9);
    expect(allProposed.some((t) => t.title === 'Manual DSA Pack')).toBe(true);
    expect(allProposed.some((t) => t.title === 'Manual SQL Set')).toBe(true);
    expect(allProposed.some((t) => t.title === 'Manual Dev Lectures')).toBe(true);

    // Also verify relocated task WITH canonical sourcePlanRef is never double-counted
    let canonRelocState = createDefaultMutableState(100);
    canonRelocState.profile.weekdayMinutes = 300;
    canonRelocState.planOverrides.blockedDates = {
      '2027-01-04': { reason: 'College event', blockedAtMs: 100 }
    };
    const rc = assignDailyTaskIntent(
      canonRelocState.daily,
      '2027-01-04',
      {
        id: 'canon-reloc-sql',
        sourcePlanRef: 'wk_1_sql',
        category: 'sql',
        title: 'Week 1 SQL',
        estimatedMin: 45,
        targetUnits: 1,
        priority: 'medium',
        locked: false,
        isCustom: false,
        allocationOrigin: 'canonical_weekly'
      },
      100
    );
    canonRelocState = { ...canonRelocState, daily: rc.nextDaily };
    const canonProp = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state: canonRelocState,
      todayIst: '2027-01-04',
      weekStartDate: '2027-01-04'
    });
    const canonSqlTasks = Object.values(canonProp.proposedByDate)
      .flat()
      .filter((t) => t.category === 'sql');
    expect(canonSqlTasks.reduce((s, t) => s + t.targetUnits, 0)).toBe(1);
  });
});
