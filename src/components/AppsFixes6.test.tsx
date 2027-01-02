import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StoreProvider } from '../data/store';
import { buildScenarioPreview } from '../data/scenarios';
import { App } from '../App';
import { buildDayPlan } from '../domain/calculations';
import { createDefaultProfile, type ProgressRecord } from '../domain/types';
import { PLAN } from '../plan';

function renderAt(scenario: 'day-one' | 'apps-demo' | 'dsa-demo', path: string) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider previewData={buildScenarioPreview(scenario)}>
        <App />
      </StoreProvider>
    </MemoryRouter>
  );
}

describe('6 review fixes — failing tests first', () => {
  it('1. Resume is a task, not an application — Week 1 does not show "0 / 1 applied"', () => {
    renderAt('day-one', '/applications');
    expect(screen.queryByText(/0 \/ 1 applied/)).not.toBeInTheDocument();
  });

  it('2. hides follow-up when stage moves past Applied (Northstar in Assessment) and supports Mark followed up', async () => {
    const { unmount } = renderAt('apps-demo', '/applications');
    // Northstar is in Assessment — must NOT show Follow-up due
    expect(screen.queryByText(/Follow-up due 13 Jan/)).not.toBeInTheDocument();
    // Acme Labs is Applied with follow-up due 16 Jan -> Mark followed up clears it!
    expect(screen.getByText(/Follow-up due 16 Jan/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark followed up' }));
    expect(screen.queryByText(/Follow-up due 16 Jan/)).not.toBeInTheDocument();
    unmount();

    // Today also must not show Northstar as follow-up due
    renderAt('apps-demo', '/today');
    expect(screen.queryByText(/Northstar Systems/)).not.toBeInTheDocument();
  });

  it('3. open application gives every field a visible label, 2 referral inputs, referral status dropdown, and sticky Save footer', () => {
    renderAt('apps-demo', '/applications?open=app-1');
    expect(screen.getByLabelText('Company')).toBeInTheDocument();
    expect(screen.getByLabelText('Role')).toBeInTheDocument();
    expect(screen.getByLabelText('Referral 1')).toBeInTheDocument();
    expect(screen.getByLabelText('Referral 2')).toBeInTheDocument();
    expect(screen.getByLabelText('Referral status').tagName).toBe('SELECT');
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('4. Plan LeetCode buttons open ProblemSheet instead of changing status in one tap', () => {
    renderAt('day-one', '/plan?group=dsa');
    fireEvent.click(screen.getByRole('button', { name: /LC 2235/ }));
    expect(screen.getByRole('dialog', { name: /LC 2235/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Status')).toHaveValue('');
  });

  it('5. Plan week rows show DSA and Core CS progress, not only Dev and Rec', () => {
    renderAt('day-one', '/plan?group=schedule');
    expect(screen.getAllByText(/DSA 0\/23/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Core CS 0\/1/).length).toBeGreaterThanOrEqual(1);
  });

  it('6. "Behind" for videos counts only earlier weeks (9 overdue - 6 today = 3 still behind, not 11)', () => {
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
    const plan = buildDayPlan('2027-01-16', profile, {}, progress, {});
    expect(plan.devBehind?.overdueFromEarlierWeeks).toBe(9);
    expect(plan.devBehind?.stillBehindAfterToday).toBe(3);
  });
});
