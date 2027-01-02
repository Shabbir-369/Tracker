import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StoreProvider } from '../data/store';
import { buildScenarioPreview } from '../data/scenarios';
import { App } from '../App';
import { buildDayPlan, formatProblemTitle, getDailyPlan } from '../domain/calculations';
import { createDefaultProfile } from '../domain/types';

function renderScenario(id: 'day-one' | 'on-track' | 'behind' | 'gap' | 'all-done') {
  return render(
    <MemoryRouter initialEntries={['/today']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider previewData={buildScenarioPreview(id)}>
        <App />
      </StoreProvider>
    </MemoryRouter>
  );
}

describe('Today content review — 7 failing tests first', () => {
  it('1. shows canonical recording topic "Your strengths" on 16 Jan and "A team you led" on 20 Jan', () => {
    const { unmount } = renderScenario('on-track');
    expect(screen.getByText(/Your strengths/)).toBeInTheDocument();
    expect(screen.queryByText(/CSS Grid vs Flexbox/)).not.toBeInTheDocument();
    unmount();

    renderScenario('behind');
    expect(screen.getByText(/A team you led/)).toBeInTheDocument();
    expect(screen.queryByText(/Explain Kadane/)).not.toBeInTheDocument();
  });

  it('2. builds screenshot scenarios strictly from the real engine (buildDayPlan) with zero hand-written tasks', () => {
    const onTrack = buildScenarioPreview('on-track');
    const engine16 = buildDayPlan('2027-01-16', onTrack.data.profile, {}, onTrack.data.progress, {});
    const onTrackTitles = Object.values(onTrack.data.tasks['2027-01-16'] ?? {})
      .sort((a, b) => a.order - b.order)
      .map((t) => t.title);
    expect(onTrackTitles).toEqual(engine16.items.map((i) => i.title));

    const behind = buildScenarioPreview('behind');
    const engine20 = buildDayPlan('2027-01-20', behind.data.profile, {}, behind.data.progress, {});
    const behindTitles = Object.values(behind.data.tasks['2027-01-20'] ?? {})
      .sort((a, b) => a.order - b.order)
      .map((t) => t.title);
    expect(behindTitles).toEqual(engine20.items.map((i) => i.title));
  });

  it('3. agrees across status line, task list, and This week on 16 Jan ("4 problems today" => 4 DSA tasks)', () => {
    renderScenario('on-track');
    expect(screen.getByRole('status')).toHaveTextContent('4 problems today');

    const scenario = buildScenarioPreview('on-track');
    const dp16 = getDailyPlan('2027-01-16', scenario.data.profile, {});
    const dsaTasks = Object.values(scenario.data.tasks['2027-01-16'] ?? {}).filter((t) => t.area === 'dsa');
    expect(dp16.newProblems).toHaveLength(4);
    expect(dsaTasks).toHaveLength(4);
    for (const p of dp16.newProblems) {
      expect(screen.getByText(new RegExp(`LC ${p.number}:`))).toBeInTheDocument();
    }
  });

  it('4. includes overdue development videos first and shows Core CS in Did not fit today when 220m limit is hit', () => {
    const { unmount } = renderScenario('behind');
    const devGroup = screen.getByRole('button', { name: /Dev videos 0 to 2, 1h/ });
    fireEvent.click(devGroup);
    expect(screen.getByText(/Dev video 0:/)).toBeInTheDocument();
    expect(screen.getByText(/Dev video 1:/)).toBeInTheDocument();
    expect(screen.getByText(/Dev video 2:/)).toBeInTheDocument();
    expect(screen.getByText(/Did not fit today/)).toBeInTheDocument();
    expect(screen.getByText(/Core CS: OOP: classes, constructors/)).toBeInTheDocument();
    unmount();

    // Also verify when a day overflows (e.g. reduced weekdayMinutes), Today shows "Did not fit today"
    const tight = buildScenarioPreview('behind');
    tight.data.profile = { ...createDefaultProfile('Shabbir'), weekdayMinutes: 140 };
    render(
      <MemoryRouter initialEntries={['/today']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <StoreProvider previewData={tight}>
          <App />
        </StoreProvider>
      </MemoryRouter>
    );
    expect(screen.getByText(/Did not fit today \(140m limit\)/)).toBeInTheDocument();
  });

  it('5. after a gap, status line says "11 behind. Start small today" instead of "4 a day"', () => {
    renderScenario('gap');
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('11 behind. Start small today');
    expect(status).not.toHaveTextContent('4 a day');
  });

  it('6. all done shows one card with "+4 today", Sunday re-solves under tomorrow, and hides tasks behind "Show completed"', () => {
    renderScenario('all-done');
    expect(screen.getByText(/\+4 today/)).toBeInTheDocument();
    expect(screen.getByText(/Tomorrow:.*5 re-solves/)).toBeInTheDocument();

    // Tasks collapsed by default behind "Show completed"
    expect(screen.queryByRole('button', { name: /Undo LC 75/ })).not.toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: /Show completed/ });
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: /Undo LC 75/ })).toBeInTheDocument();
  });

  it('7. uses one shared formatProblemTitle function with consistent minor-word capitalisation', () => {
    expect(typeof formatProblemTitle).toBe('function');
    expect(formatProblemTitle({ number: 121, title: 'Best Time To Buy And Sell Stock' })).toBe(
      'LC 121: Best Time to Buy and Sell Stock'
    );
    expect(formatProblemTitle({ number: 2149, title: 'Rearrange Array Elements By Sign' })).toBe(
      'LC 2149: Rearrange Array Elements by Sign'
    );
  });
});
