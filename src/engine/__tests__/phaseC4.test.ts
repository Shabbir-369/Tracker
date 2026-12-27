import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PlanSeed } from '../../types/plan';
import { createEmptyDatabase } from '../../data/backup';
import { computeWeeklySummary } from '../weekly';

const plan = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'plan-seed.json'), 'utf-8')
) as PlanSeed;

describe('Phase C4: exam weeks keep zero or None targets at 0 in This week', () => {
  it('sets development, core_cs, sql, and aptitude targets to 0 during MST-1 exam week', () => {
    const db = createEmptyDatabase();
    const mst = computeWeeklySummary(
      '2027-03-03',
      plan,
      db.sessions,
      db.daily,
      db.logs,
      db.settings.statusSemantics
    )!;

    expect(mst.week.week).toBe(9);
    expect(mst.areas.find((a) => a.key === 'lectures_dev')!.target).toBe(0);
    expect(mst.areas.find((a) => a.key === 'core_cs')!.target).toBe(0);
    expect(mst.areas.find((a) => a.key === 'sql')!.target).toBe(0);
    expect(mst.areas.find((a) => a.key === 'aptitude')!.target).toBe(0);
  });

  it('treats explicit "None" or "0" targets as 0 even outside calendar exam events', () => {
    const db = createEmptyDatabase();
    const customPlan: PlanSeed = JSON.parse(JSON.stringify(plan)) as PlanSeed;
    customPlan.weeks[0]!.development = 'None';
    customPlan.weeks[0]!.coreCs = 'None';
    customPlan.weeks[0]!.applications = 'None';
    const w1 = computeWeeklySummary(
      '2027-01-01',
      customPlan,
      db.sessions,
      db.daily,
      db.logs,
      db.settings.statusSemantics
    )!;

    expect(w1.areas.find((a) => a.key === 'lectures_dev')!.target).toBe(0);
    expect(w1.areas.find((a) => a.key === 'core_cs')!.target).toBe(0);
    expect(w1.areas.find((a) => a.key === 'applications')!.target).toBe(0);
  });
});
