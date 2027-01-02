import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StoreProvider } from '../data/store';
import { buildScenarioPreview } from '../data/scenarios';
import { App } from '../App';
import { buildDayPlan, computeWeekSummary } from '../domain/calculations';
import { createDefaultProfile, type ProgressRecord } from '../domain/types';
import { PLAN } from '../plan';

function renderAt(
  path: string,
  edits: Record<string, { target?: number; title?: string; date?: string; hidden?: boolean; note?: string; updatedAt: number }> = {},
  progress?: Record<string, ProgressRecord>
) {
  const preview = buildScenarioPreview('day-one');
  preview.data.edits = edits;
  if (progress) preview.data.progress = progress;
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider previewData={preview}>
        <App />
      </StoreProvider>
    </MemoryRouter>
  );
}

describe('5 review fixes — failing tests first', () => {
  it('1. removes whole-week checkboxes on Plan week/day rows, derives state from child problems, and shares progress across Plan/DSA/Today', async () => {
    const { unmount } = renderAt('/plan?group=schedule');
    // Whole-week checkbox "Toggle 1" must NOT exist on Week by week rows
    expect(screen.queryByRole('button', { name: 'Toggle 1' })).not.toBeInTheDocument();
    unmount();

    // Opening LC 2235 inside Plan January DSA list opens the shared ProblemSheet; saving updates Plan row to "1 / 2"
    renderAt('/plan?group=dsa');
    const lc2235Btn = screen.getByRole('button', { name: /Open LC 2235/ });
    fireEvent.click(lc2235Btn);
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'solved' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save log' }));
    expect((await screen.findAllByText('1 / 2')).length).toBeGreaterThanOrEqual(1);
  }, 15000);

  it('2. shows edited value 80 directly in DSA field with "original: 74" beside it, and drives Today & DSA Roadmap', () => {
    const edits = { 'month-01': { target: 80, updatedAt: 1 } };
    const u1 = renderAt('/plan?group=overview', edits);
    expect(screen.getAllByText(/80\s*\(original:\s*74\)/).length).toBeGreaterThanOrEqual(1);
    u1.unmount();

    const u2 = renderAt('/today', edits);
    expect(screen.getByText('0 / 80')).toBeInTheDocument();
    u2.unmount();

    renderAt('/dsa?view=roadmap', edits);
    expect(screen.getByText(/0 \/ 80/)).toBeInTheDocument();
    expect(screen.getByText(/original:\s*74/)).toBeInTheDocument();
  });

  it('3. schedules overdue videos from earlier weeks first, caps to routine dev time, and reports how many are still behind', () => {
    const profile = createDefaultProfile('Shabbir');
    const progress: Record<string, ProgressRecord> = {};
    for (let i = 0; i < 35; i++) {
      const p = PLAN.dsa.newProblems[i]!;
      progress[p.id] = {
        status: 'solved',
        firstSolvedDate: p.isoDate ?? '2027-01-15',
        lastDate: p.isoDate ?? '2027-01-15',
        attempts: 1,
        minutes: 28,
        updatedAt: i + 1
      };
    }
    // On Sat 16 Jan (weekend dev routine = 120 min => max 6 videos at 20m each),
    // with 0 videos done from Week 1 (0..8 = 9 overdue) + Week 2 (9..16 = 8) = 17 unfinished.
    const plan = buildDayPlan('2027-01-16', profile, {}, progress, {});
    const devIds = plan.items.filter((i) => i.area === 'development').map((i) => i.sourceId);
    expect(devIds).toEqual([
      'dev-lec-0',
      'dev-lec-1',
      'dev-lec-2',
      'dev-lec-3',
      'dev-lec-4',
      'dev-lec-5'
    ]);
    expect(plan.devBehind?.overdueFromEarlierWeeks).toBe(9);
    expect(plan.devBehind?.stillBehindAfterToday).toBe(3);
  });

  it('4. includes Week 1 "Resume" as a task in buildDayPlan and inside This week summary', () => {
    const profile = createDefaultProfile('Shabbir');
    const wk1 = computeWeekSummary('2027-01-01', profile, {}, {}, {});
    const resumeArea = wk1.areas.find((a) => a.area === 'applications');
    expect(resumeArea).toBeDefined();
    expect(resumeArea?.target).toBe(1);
    expect(resumeArea?.label).toBe('Resume');

    const day1 = buildDayPlan('2027-01-01', profile, {}, {}, {});
    expect(day1.items.some((i) => i.sourceId === 'week-01-resume')).toBe(true);
  });

  it('5. replaces Edit, Hide, and Reset buttons in Plan edit mode with one menu per row', () => {
    renderAt('/plan?group=overview&edit=1');
    // Direct inline "Reset to original" / "Hide" buttons should NOT clutter the row before opening menu
    expect(screen.queryByRole('button', { name: 'Hide' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Row actions for/ }).length).toBeGreaterThanOrEqual(1);
  });
});
