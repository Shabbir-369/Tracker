import { describe, expect, it } from 'vitest';
import { buildDayPlan } from './calculations';
import { createDefaultProfile, type ProgressRecord } from './types';

describe('Two last fixes — unit tests (failing first)', () => {
  it('1. queues unfinished Core CS and aptitude from earlier weeks first on 16 Jan with behind counts', () => {
    const profile = createDefaultProfile('Shabbir');
    const plan = buildDayPlan('2027-01-16', profile, {}, {}, {});
    const core = plan.items.find((i) => i.area === 'coreCs') ?? plan.overflow.find((i) => i.area === 'coreCs');
    const apt = plan.items.find((i) => i.area === 'aptitude') ?? plan.overflow.find((i) => i.area === 'aptitude');

    expect(core?.title).toContain('OOP: classes, constructors');
    expect(apt?.title).toContain('Percentages');
    expect(plan.coreCsBehind?.overdueFromEarlierWeeks).toBe(1);
    expect(plan.aptitudeBehind?.overdueFromEarlierWeeks).toBe(1);

    // Once week 1 Core CS and Aptitude are done, 16 Jan advances to week 2 topics with 0 behind
    const prog: Record<string, ProgressRecord> = {
      'corecs-01': { status: 'done', lastDate: '2027-01-09', attempts: 1, minutes: 30, updatedAt: 1 },
      'sqlapt-01': { status: 'done', lastDate: '2027-01-09', attempts: 1, minutes: 45, updatedAt: 2 }
    };
    const nextPlan = buildDayPlan('2027-01-16', profile, {}, prog, {});
    const nextCore = nextPlan.items.find((i) => i.area === 'coreCs') ?? nextPlan.overflow.find((i) => i.area === 'coreCs');
    const nextApt = nextPlan.items.find((i) => i.area === 'aptitude') ?? nextPlan.overflow.find((i) => i.area === 'aptitude');
    expect(nextCore?.title).toContain('OOP: inheritance, polymorphism');
    expect(nextApt?.title).toContain('Ratio and proportion');
    expect(nextPlan.coreCsBehind?.overdueFromEarlierWeeks).toBe(0);
    expect(nextPlan.aptitudeBehind?.overdueFromEarlierWeeks).toBe(0);
  });
});
