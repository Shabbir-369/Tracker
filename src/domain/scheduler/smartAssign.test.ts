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
});
