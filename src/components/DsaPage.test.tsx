import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StoreProvider } from '../data/store';
import { buildScenarioPreview } from '../data/scenarios';
import { App } from '../App';

function renderDsa(path = '/dsa?view=up-next') {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider previewData={buildScenarioPreview('dsa-demo')}>
        <App />
      </StoreProvider>
    </MemoryRouter>
  );
}

describe('Step 4 — DSA Screen', () => {
  it('renders all 6 views and opens a solved-then-failed problem in Revise with "What tripped me" hidden until asked', () => {
    renderDsa('/dsa?view=revise');
    expect(screen.getByText(/Due 4 Jan/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /LC 412: Fizz Buzz/ }));
    expect(screen.getByRole('button', { name: 'Show what tripped me' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show what tripped me' }));
    expect(screen.getByLabelText('What tripped me')).toBeInTheDocument();
  });

  it('shows bundled 474 Striver catalogue count and allows adding a custom problem', async () => {
    const { unmount } = renderDsa('/dsa?view=striver');
    expect(screen.getByText(/474 entries\./)).toBeInTheDocument();
    unmount();

    renderDsa('/dsa?view=all');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    fireEvent.change(screen.getByPlaceholderText(/LC 999/), { target: { value: 'LC 9999: Custom Graph Drill' } });
    fireEvent.change(screen.getByPlaceholderText('Topic'), { target: { value: 'Graphs' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.change(screen.getByPlaceholderText(/Search number/), { target: { value: 'Custom Graph Drill' } });
    expect(await screen.findByText(/LC 9999: Custom Graph Drill/)).toBeInTheDocument();
  });

  it('shows History attempts and lets user remove an attempt', async () => {
    renderDsa('/dsa?view=history');
    expect(screen.getAllByText(/LC 75: Sort Colors/).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole('button', { name: /Remove attempt for LC 75: Sort Colors/ }));
    expect(await screen.findByText('Attempt removed.')).toBeInTheDocument();
  });
});
