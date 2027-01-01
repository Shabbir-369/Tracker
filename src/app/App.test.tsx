import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TrackerProvider } from '../data/Repository';
import { Shell } from './Shell';
import { AppRoutes } from './App';
import { BOOTSTRAP_COMMIT_ID } from '../data/bootstrap';

function renderWithRoute(initialRoute = '/today', authDisplayName?: string) {
  return render(
    <TrackerProvider authDisplayName={authDisplayName}>
      <MemoryRouter
        initialEntries={[initialRoute]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <Shell>
          <AppRoutes />
        </Shell>
      </MemoryRouter>
    </TrackerProvider>
  );
}

describe('Phase B1 App Shell & Local Repository Integration', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders Today with Google displayName fallback when profile name is empty and never hardcodes Movie', async () => {
    renderWithRoute('/today', 'Shabbir Ezzy');

    await waitFor(() => {
      expect(screen.getByText('Hello, Shabbir Ezzy')).toBeInTheDocument();
    });
    expect(screen.queryByText(/movie/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Phase B1\/B2 foundation active/)).toBeInTheDocument();
  });

  it('persists profile edits and records sequential commits anchored to Gate A bootstrap commit', async () => {
    renderWithRoute('/settings');

    await waitFor(() => {
      expect(screen.getByDisplayValue('2028')).toBeInTheDocument();
    });

    const nameInput = screen.getByPlaceholderText('Enter display name');
    fireEvent.change(nameInput, { target: { value: 'Shabbir' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));

    await waitFor(() => {
      expect(screen.getByText(/#2 · Update profile settings/)).toBeInTheDocument();
    });
    expect(
      screen.getByText(new RegExp(`base: ${BOOTSTRAP_COMMIT_ID}`))
    ).toBeInTheDocument();
  });

  it('renders DSA canonical search across 450 new and 50 Aug re-solves', async () => {
    renderWithRoute('/dsa');

    await waitFor(() => {
      expect(screen.getByText('DSA Roadmap Catalog')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('Search by LC #, title, topic, or date...');
    fireEvent.change(searchInput, { target: { value: '493' } });

    expect(screen.getByText('LC 493')).toBeInTheDocument();
    expect(screen.getByText('7-day re-solve')).toBeInTheDocument();
  });
});
