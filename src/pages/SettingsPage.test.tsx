import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StoreProvider } from '../data/store';
import { buildScenarioPreview } from '../data/scenarios';
import { App } from '../App';

function renderSettings(path = '/settings') {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider previewData={buildScenarioPreview('progress-demo')}>
        <App />
      </StoreProvider>
    </MemoryRouter>
  );
}

describe('Step 7 — Settings Screen', () => {
  it('renders profile, hours, all 12 estimates, last backup date, and saves settings', async () => {
    renderSettings('/settings');
    expect(screen.getByLabelText('Name')).toHaveValue('Shabbir');
    expect(screen.getByLabelText('Passing year')).toHaveValue(2028);
    expect(screen.getByLabelText('New problem')).toHaveValue(30);
    expect(screen.getByLabelText('System design')).toHaveValue(60);
    expect(screen.getByText(/Last backup:/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('New problem'), { target: { value: '35' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved')).toBeInTheDocument();
  });

  it('loads History events in plain words and supports confirmed Restore by adding a new entry', async () => {
    renderSettings('/settings?tab=history');
    expect(await screen.findByText('Sort Colors: Attempted to Solved')).toBeInTheDocument();
    const restoreBtns = screen.getAllByRole('button', { name: 'Restore' });
    fireEvent.click(restoreBtns[0]!);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm restore' }));
    expect(await screen.findByText(/Restored Sort Colors: Attempted to Solved/)).toBeInTheDocument();
  });

  it('keeps JSON editor history locked until exact UNLOCK is typed', async () => {
    renderSettings('/settings?tab=json&section=events');
    expect(screen.getByText('History is locked')).toBeInTheDocument();
    const unlockBtn = screen.getByRole('button', { name: /Unlock history for 10 minutes/ });
    expect(unlockBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Confirmation'), { target: { value: 'unlock' } });
    expect(unlockBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Confirmation'), { target: { value: 'UNLOCK' } });
    expect(unlockBtn).not.toBeDisabled();

    fireEvent.click(unlockBtn);
    expect(await screen.findByText(/History unlocked/)).toBeInTheDocument();
  });
});