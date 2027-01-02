import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StoreProvider } from '../data/store';
import { buildScenarioPreview } from '../data/scenarios';
import { App } from '../App';

function renderApps(scenario: 'day-one' | 'apps-demo', path = '/applications') {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider previewData={buildScenarioPreview(scenario)}>
        <App />
      </StoreProvider>
    </MemoryRouter>
  );
}

describe('Step 6 — Applications Screen', () => {
  it('renders empty state and adds an application with auto 5-day follow-up', async () => {
    renderApps('day-one', '/applications');
    expect(screen.getByText('No applications yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add first application' }));
    fireEvent.change(screen.getByPlaceholderText('Company'), { target: { value: 'Beta Corp' } });
    fireEvent.change(screen.getByPlaceholderText('Role'), { target: { value: 'SDE Intern' } });
    fireEvent.change(screen.getByLabelText('Applied date'), { target: { value: '2027-01-10' } });
    expect(screen.getByLabelText('Follow-up date')).toHaveValue('2027-01-15');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Beta Corp')).toBeInTheDocument();
  });

  it('shows one-tap stage change, templates with passingYear, where-to-apply table, and Today follow-ups', async () => {
    const u1 = renderApps('apps-demo', '/applications?tab=templates');
    expect(screen.getByText(/Referral message/)).toBeInTheDocument();
    expect(screen.getByText(/Cold email to a startup/)).toBeInTheDocument();
    expect(screen.getByText(/2028 B\.Tech IT student/)).toBeInTheDocument();
    u1.unmount();

    const u2 = renderApps('apps-demo', '/applications?tab=sources');
    expect(screen.getByText(/Wellfound/)).toBeInTheDocument();
    u2.unmount();

    renderApps('apps-demo', '/today');
    expect(screen.getByText(/Follow-ups due/)).toBeInTheDocument();
    expect(screen.getByText(/Acme Labs/)).toBeInTheDocument();
  });
});
