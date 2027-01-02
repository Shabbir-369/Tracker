import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StoreProvider } from '../data/store';
import { buildScenarioPreview, type ScenarioId } from '../data/scenarios';
import { App } from '../App';

function renderAt(scenario: ScenarioId, path: string) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider previewData={buildScenarioPreview(scenario)}>
        <App />
      </StoreProvider>
    </MemoryRouter>
  );
}

describe('7 review fixes — UI tests (failing first)', () => {
  it('4 & 7. Progress renders HTML chart axis labels (12px+ safe) and Sunday review as short rows', () => {
    renderAt('progress-demo', '/progress');
    // Chart axis labels rendered outside scaled SVG so 390px text is never shrunk below 12px
    const chartCard = screen.getByRole('region', { name: 'DSA progress chart' });
    expect(chartCard.querySelectorAll('svg text').length).toBe(0);

    // Sunday review uses short rows (Active days, Time logged, etc.), not one concatenated paragraph
    const review = screen.getByRole('region', { name: 'Sunday review' });
    expect(review).toHaveTextContent('Active days');
    expect(review).toHaveTextContent('Time logged');
    expect(screen.queryByText(/DSA new: 13\/18 · Re-solves: 0\/11/)).not.toBeInTheDocument();
  });

  it('5. History shows plain words, hides raw JSON behind Details, and asks to confirm Restore', async () => {
    renderAt('progress-demo', '/settings?tab=history');
    expect(await screen.findByText('Sort Colors: Attempted to Solved')).toBeInTheDocument();
    // Raw JSON hidden until Details clicked
    expect(screen.queryByText(/"attempted"/)).not.toBeInTheDocument();
    const detailsBtns = screen.getAllByRole('button', { name: 'Details' });
    fireEvent.click(detailsBtns[0]!);
    expect(screen.getByText(/"attempted"/)).toBeInTheDocument();

    // Clicking Restore asks for confirmation stating what will change
    const restoreBtns = screen.getAllByRole('button', { name: 'Restore' });
    fireEvent.click(restoreBtns[0]!);
    const dialog = screen.getByRole('dialog', { name: /Confirm restore/i });
    expect(dialog).toHaveTextContent('Sort Colors');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm restore' }));
    expect(await screen.findByText(/Restored Sort Colors/i)).toBeInTheDocument();
  });

  it('6. Today groups development videos into one expandable row ("Dev videos 0 to 5, 2h") with each tickable', () => {
    renderAt('on-track', '/today');
    const groupBtn = screen.getByRole('button', { name: /Dev videos 0 to 5, 2h/ });
    expect(groupBtn).toBeInTheDocument();
    // Individual videos hidden inside the collapsed group initially
    expect(screen.queryByText('Dev video 0: web basics, HTML')).not.toBeInTheDocument();
    fireEvent.click(groupBtn);
    expect(screen.getByText('Dev video 0: web basics, HTML')).toBeInTheDocument();
    // Each video remains individually tickable
    fireEvent.click(screen.getByRole('button', { name: 'Mark Dev video 0: web basics, HTML done' }));
    expect(screen.getByText(/1 \/ 6/)).toBeInTheDocument();
  });
});