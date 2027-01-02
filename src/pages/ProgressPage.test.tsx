import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StoreProvider } from '../data/store';
import { buildScenarioPreview, type ScenarioId } from '../data/scenarios';
import { App } from '../App';

function renderProgress(scenario: ScenarioId) {
  return render(
    <MemoryRouter initialEntries={['/progress']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider previewData={buildScenarioPreview(scenario)}>
        <App />
      </StoreProvider>
    </MemoryRouter>
  );
}

describe('Step 7 — Progress Screen', () => {
  it('renders honest status sentence, area table, SVG charts, edited target legend, forecast, and Sunday review', async () => {
    renderProgress('progress-demo');
    expect(screen.getByText(/On track: 36 of 80 DSA problems solved/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /DSA line chart/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /heatmap/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /hours per week/ })).toBeInTheDocument();
    expect(screen.getByText('Edited target')).toBeInTheDocument();
    expect(screen.getByText(/Aptitude accuracy/)).toBeInTheDocument();
    expect(screen.getByText(/Mock scores/)).toBeInTheDocument();
    expect(screen.getByText(/Filler words/)).toBeInTheDocument();
    expect(screen.getByText(/projected to reach 450 by/)).toBeInTheDocument();

    // Save Sunday review answers
    fireEvent.change(screen.getByLabelText('What went well this week?'), {
      target: { value: 'Consistent morning DSA.' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save review' }));
    expect(await screen.findByText('Review saved')).toBeInTheDocument();
  });

  it('hides forecast when fewer than 7 days of data exist', () => {
    renderProgress('day-one');
    expect(screen.getByText(/Need at least 7 days of logged data to forecast/)).toBeInTheDocument();
    expect(screen.getAllByText('No entries yet').length).toBe(3);
  });
});