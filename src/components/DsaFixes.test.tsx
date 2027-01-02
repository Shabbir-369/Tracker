import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StoreProvider } from '../data/store';
import { buildScenarioPreview } from '../data/scenarios';
import { App } from '../App';
import { getDueRevisions } from '../domain/dsa';
import { createDefaultProfile, type ProgressRecord } from '../domain/types';
import { PLAN } from '../plan';

function renderDsa(path = '/dsa?view=up-next', customProgress?: Record<string, ProgressRecord>) {
  const preview = buildScenarioPreview('dsa-demo');
  if (customProgress) {
    preview.data.progress = customProgress;
  }
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider previewData={preview}>
        <App />
      </StoreProvider>
    </MemoryRouter>
  );
}

describe('DSA review — 7 failing tests first', () => {
  it('1. keeps never-solved attempted LC 75 out of Revise, labels it Retry in Up next, and counts as new when solved', () => {
    const preview = buildScenarioPreview('dsa-demo');
    const due = getDueRevisions(preview.data.progress, preview.data.custom, '2027-01-16');
    expect(due.some((d) => d.problem.id === 'lc-75')).toBe(false);

    renderDsa('/dsa?view=up-next');
    expect(screen.getByText('Retry')).toBeInTheDocument();
  });

  it('2. Revise shows today due re-solves (1, or 5 on Sunday) failed first, rest under collapsed Waiting (n), and "Due 4 Jan"', () => {
    const prog: Record<string, ProgressRecord> = {};
    // Seed 3 solved problems due Jan 4 (3d review) and 1 previously-solved problem that failed a re-solve (attempted with firstSolvedDate set!)
    for (let i = 0; i < 3; i++) {
      const p = PLAN.dsa.newProblems[i]!;
      prog[p.id] = {
        status: 'solved',
        firstSolvedDate: '2027-01-01',
        lastDate: '2027-01-01',
        attempts: 1,
        minutes: 20,
        updatedAt: i + 1
      };
    }
    prog['lc-9'] = {
      status: 'attempted',
      firstSolvedDate: '2027-01-01',
      lastDate: '2027-01-10',
      attempts: 2,
      minutes: 30,
      mistake: 'Overflow',
      updatedAt: 99
    };

    renderDsa('/dsa?view=revise', prog);
    // On non-Sunday Jan 16, only 1 due re-solve at top (the failed one first!), rest under collapsed Waiting (3)
    expect(screen.getByText(/LC 9: Palindrome Number/)).toBeInTheDocument();
    expect(screen.getByText(/Due 11 Jan/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Waiting \(3\)/ })).toBeInTheDocument();
    // Waiting items hidden until expanded
    expect(screen.queryByText(/LC 2235: Add Two Integers/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Waiting \(3\)/ }));
    expect(screen.getByText(/LC 2235: Add Two Integers/)).toBeInTheDocument();
    expect(screen.getAllByText(/Due 4 Jan/).length).toBeGreaterThanOrEqual(1);
  });

  it('3. ProblemSheet does not preselect status, requires choosing before saving, and defaults minutes to 30 (new/retry) or 12 (re-solve)', () => {
    const { unmount } = renderDsa('/dsa?view=up-next&open=lc-75');
    expect(screen.getByLabelText('Status')).toHaveValue('');
    expect(screen.getByLabelText('Minutes')).toHaveValue(30);
    expect(screen.getByRole('button', { name: 'Save log' })).toBeDisabled();
    unmount();

    const prog: Record<string, ProgressRecord> = {
      'lc-2235': {
        status: 'solved',
        firstSolvedDate: '2027-01-01',
        lastDate: '2027-01-01',
        attempts: 1,
        minutes: 20,
        updatedAt: 1
      }
    };
    renderDsa('/dsa?view=revise&open=lc-2235&resolve=1', prog);
    expect(screen.getByLabelText('Status')).toHaveValue('');
    expect(screen.getByLabelText('Minutes')).toHaveValue(12);
    expect(screen.getByRole('button', { name: 'Save log' })).toBeDisabled();
  });

  it('4. displays all 6 DSA view tabs in a 2-row x 3-column grid (no horizontal scroll cut-off)', () => {
    renderDsa('/dsa?view=up-next');
    const tablist = screen.getByRole('tablist', { name: 'DSA views' });
    expect(tablist.className).toContain('grid-cols-3');
  });

  it('5. formats dates as "6 Jan" everywhere and does not repeat topic or count under Roadmap day heading', () => {
    const { unmount } = renderDsa('/dsa?view=roadmap');
    expect(screen.getAllByText(/\b6 Jan\b/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/2027-01-06/)).not.toBeInTheDocument();
    // Day heading Fri 1 has 2 / 2; should NOT repeat "C++ basics, STL (2/2)"
    expect(screen.queryByText(/C\+\+ basics, STL \(2\/2\)/)).not.toBeInTheDocument();
    unmount();

    // Ensure profile stays cleanly compatible
    expect(createDefaultProfile('Shabbir').estimates.resolve).toBe(12);
  });

  it('6. removes "474 vs 495" developer note and uses "Not started" instead of "Unseen"', () => {
    const { unmount } = renderDsa('/dsa?view=striver');
    expect(screen.queryByText(/495/)).not.toBeInTheDocument();
    expect(screen.getAllByText('Not started').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Unseen')).not.toBeInTheDocument();
    unmount();

    renderDsa('/dsa?view=up-next');
    expect(screen.getAllByText('Not started').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Unseen')).not.toBeInTheDocument();
  });

  it('7. deleting an attempt in History shows Undo and restores the deleted attempt cleanly', async () => {
    renderDsa('/dsa?view=history');
    fireEvent.click(screen.getByRole('button', { name: /Remove attempt for LC 75: Sort Colors/ }));
    expect(await screen.findByText('Attempt removed.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText(/LC 75: Sort Colors/)).toBeInTheDocument();
  });
});
