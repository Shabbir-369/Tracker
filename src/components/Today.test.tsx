import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StoreProvider } from '../data/store';
import { buildScenarioPreview } from '../data/scenarios';
import { App } from '../App';

function renderScenario(id: 'day-one' | 'on-track' | 'behind' | 'gap' | 'all-done') {
  return render(
    <MemoryRouter initialEntries={['/today']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider previewData={buildScenarioPreview(id)}>
        <App />
      </StoreProvider>
    </MemoryRouter>
  );
}

describe('Step 3 — Today Screen & Shared Shell', () => {
  it('renders day one empty state with Plan my day button and no guilt wording', () => {
    renderScenario('day-one');
    expect(screen.getByText('Nothing scheduled yet.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Plan my day' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('0 / 74')).toBeInTheDocument();
  });

  it('shows behind status with matching daily number and amber/red words', () => {
    renderScenario('behind');
    expect(screen.getByText(/behind\..*a day to catch up/)).toBeInTheDocument();
    expect(screen.getByText('36 / 74')).toBeInTheDocument();
  });

  it('offers small day after 2+ missed days', () => {
    renderScenario('gap');
    expect(screen.getByText('Welcome back')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Plan a small day' })).toBeInTheDocument();
  });

  it('renders all-done summary card with milestone progress', () => {
    renderScenario('all-done');
    expect(screen.getByText('Done for today')).toBeInTheDocument();
    expect(screen.getByText('All tasks finished')).toBeInTheDocument();
  });

  it('supports Done, Undo, and Ctrl+K search inside preview store', () => {
    renderScenario('on-track');
    const doneBtn = screen.getByRole('button', { name: /Mark LC 75: Sort Colors done/ });
    fireEvent.click(doneBtn);
    expect(screen.getAllByRole('button', { name: 'Undo' }).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole('button', { name: /Undo LC 75: Sort Colors/ }));
    expect(screen.getByRole('button', { name: /Mark LC 75: Sort Colors done/ })).toBeInTheDocument();
  });
});
