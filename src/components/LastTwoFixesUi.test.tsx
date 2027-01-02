import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StoreProvider } from '../data/store';
import { buildScenarioPreview } from '../data/scenarios';
import { App } from '../App';

function renderAt(scenario: 'on-track' | 'progress-demo', path: string) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider previewData={buildScenarioPreview(scenario)}>
        <App />
      </StoreProvider>
    </MemoryRouter>
  );
}

describe('Two last fixes — UI tests (failing first)', () => {
  it('1. Today on 16 Jan with nothing done shows week 1 Core CS and Percentages plus behind counts', () => {
    renderAt('on-track', '/today');
    expect(screen.getByText(/OOP: classes, constructors/)).toBeInTheDocument();
    expect(screen.getByText(/Percentages/)).toBeInTheDocument();
    expect(screen.getByText(/Core CS: 1 behind from earlier weeks/)).toBeInTheDocument();
    expect(screen.getByText(/Aptitude: 1 behind from earlier weeks/)).toBeInTheDocument();
  });

  it('2. places DSA chart and heatmap month labels at the first day of each month (Aug not at 100%)', () => {
    renderAt('progress-demo', '/progress');
    const chartAug = document.querySelector('[aria-label="DSA progress chart"] [data-month="Aug"]') as HTMLElement | null;
    const hmAug = document.querySelector('[aria-label="Activity heatmap"] [data-month="Aug"]') as HTMLElement | null;
    expect(chartAug).not.toBeNull();
    expect(hmAug).not.toBeNull();

    const chartLeft = parseFloat(chartAug!.style.left);
    const hmLeft = parseFloat(hmAug!.style.left);
    // 2027-08-01 is day index 212 of 242 (~87.6%) — NOT 100% right edge
    expect(chartLeft).toBeGreaterThan(85);
    expect(chartLeft).toBeLessThan(90);
    // 2027-08-01 is column 30 of 36 (~83.3%) — NOT 100% right edge
    expect(hmLeft).toBeGreaterThan(80);
    expect(hmLeft).toBeLessThan(88);
  });
});
