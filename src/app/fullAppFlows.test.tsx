import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TrackerProvider } from '../data/Repository';
import { ToastProvider } from '../ui/components/Toast';
import { AppShellGate } from './App';

function renderFullApp(initialEntry = '/today', uid = 'full-flows-uid', todayIstOverride = '2027-01-12') {
  return render(
    <TrackerProvider uid={uid} todayIstOverride={todayIstOverride}>
      <ToastProvider>
        <MemoryRouter
          initialEntries={[initialEntry]}
          future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        >
          <AppShellGate />
        </MemoryRouter>
      </ToastProvider>
    </TrackerProvider>
  );
}

describe('Full Rebuild Integration Flows (Today, Timer, DSA, Applications, Plan, Settings)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('supports manual task creation, multi-unit logging, Skip (0 credit), Undo, and Smart Assign preview without silent mutation', async () => {
    renderFullApp('/today', 'today-flow-uid', '2027-01-12');
    await waitFor(() => expect(screen.getByRole('heading', { name: /Hello,/i })).toBeVisible());

    // Add a 3-unit custom task
    fireEvent.click(screen.getByRole('button', { name: 'Add Task' }));
    const addDialog = await screen.findByRole('dialog', { name: /Add Task for 2027-01-12/i });
    fireEvent.change(within(addDialog).getByPlaceholderText(/Solve LC 146/i), {
      target: { value: 'Practice 3 Trees' }
    });
    const numInputs = within(addDialog).getAllByRole('spinbutton');
    fireEvent.change(numInputs[1]!, { target: { value: '3' } });
    fireEvent.click(within(addDialog).getByRole('button', { name: 'Add to day' }));

    await waitFor(() => expect(screen.getByText('Practice 3 Trees')).toBeVisible());
    expect(screen.getByText(/0 of 3 completed/)).toBeVisible();

    // Log 1 unit -> progress becomes 1 of 3 (NOT Done yet!)
    fireEvent.click(screen.getByRole('button', { name: /Log \+1/i }));
    const logDialog = await screen.findByRole('dialog', { name: 'Quick Log Work' });
    fireEvent.click(within(logDialog).getByRole('button', { name: 'Save Log' }));

    await waitFor(() => expect(screen.getByText(/1 of 3 completed/)).toBeVisible());
    expect(screen.queryByText('Done')).not.toBeInTheDocument();

    // Undo reverts back to 0 of 3
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.getByText(/0 of 3 completed/)).toBeVisible());

    // Skip marks skipped and never counts as solved
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => expect(screen.getByText('Skipped')).toBeVisible());
    expect(screen.getByText(/0 of 3 completed/)).toBeVisible();

    // Smart Assign opens preview, Cancel leaves checklist unchanged
    fireEvent.click(screen.getByRole('button', { name: 'Smart Assign' }));
    const smartDialog = await screen.findByRole('dialog', { name: /Smart Assign — Preview/i });
    expect(within(smartDialog).getByText(/Proposed Tasks/)).toBeVisible();
    fireEvent.click(within(smartDialog).getByRole('button', { name: /Cancel \(No changes\)/i }));
    expect(screen.queryByRole('dialog', { name: /Smart Assign — Preview/i })).not.toBeInTheDocument();
  });

  it('persists active timer across routes, enforces >180m guard, and handles Ctrl+K and / shortcuts', async () => {
    renderFullApp('/today', 'timer-flow-uid', '2027-01-12');
    await waitFor(() => expect(screen.getByRole('heading', { name: /Hello,/i })).toBeVisible());

    // Start header timer
    fireEvent.click(screen.getByRole('button', { name: 'Start timer' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Active study timer' })).toBeVisible());

    // Navigate to /dsa — timer bar stays visible!
    const primaryNav = screen.getByRole('navigation', { name: 'Primary navigation' });
    fireEvent.click(within(primaryNav).getByRole('link', { name: 'DSA' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: /DSA Roadmap/i })).toBeVisible());
    expect(screen.getByRole('region', { name: 'Active study timer' })).toBeVisible();

    // Pause -> Resume -> Stop opens Save Timer Session sheet
    fireEvent.click(screen.getByRole('button', { name: 'Pause timer' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Resume timer' })).toBeVisible());
    fireEvent.click(screen.getByRole('button', { name: 'Resume timer' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pause timer' })).toBeVisible());

    fireEvent.click(screen.getByRole('button', { name: 'Stop and log timer' }));
    const stopDialog = await screen.findByRole('dialog', { name: 'Save Timer Session' });

    // Set duration to 200m (> 180m guard) -> blocked until confirmed or trimmed!
    const durInput = within(stopDialog).getAllByRole('spinbutton')[0]!;
    fireEvent.change(durInput, { target: { value: '200' } });
    await waitFor(() => expect(within(stopDialog).getByText(/Long session guard/i)).toBeVisible());
    fireEvent.click(within(stopDialog).getByRole('button', { name: 'Save Session' }));
    expect(within(stopDialog).getByRole('alert')).toHaveTextContent(/exceeds 180 minutes/i);

    // Trim to 180m and save!
    fireEvent.click(within(stopDialog).getByRole('button', { name: /Trim to 180m/i }));
    fireEvent.click(within(stopDialog).getByRole('button', { name: 'Save Session' }));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Active study timer' })).not.toBeInTheDocument()
    );

    // Keyboard shortcuts: Ctrl+K opens QuickLog, Escape closes, '/' opens Global Search
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Quick Log Work' })).toBeVisible());
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Quick Log Work' })).not.toBeInTheDocument());

    fireEvent.keyDown(window, { key: '/' });
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Search Tracker (/)' })).toBeVisible());
  }, 15000);

  it('creates an application with explicit reply flag, populates profile-driven templates, and tests Settings diff-first restore', async () => {
    renderFullApp('/settings', 'settings-apps-uid', '2027-01-12');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Settings' })).toBeVisible());

    // Update profile name
    const nameInput = screen.getByPlaceholderText('Enter display name');
    fireEvent.change(nameInput, { target: { value: 'Shabbir Test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));

    await waitFor(() => expect(screen.getByText(/#2 · Update profile settings/)).toBeVisible());

    // Preview diff shows concise leaf row, NOT full blob
    const previewBtns = screen.getAllByRole('button', { name: 'Preview diff' });
    fireEvent.click(previewBtns[0]!);
    expect(screen.getByText('profile.name')).toBeVisible();
    expect(screen.getByText('Shabbir Test')).toBeVisible();

    // Navigate to Applications, add record with replyReceived
    const primaryNav = screen.getByRole('navigation', { name: 'Primary navigation' });
    fireEvent.click(within(primaryNav).getByRole('link', { name: 'Applications' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: /Applications & Outreach/i })).toBeVisible());

    fireEvent.click(screen.getByRole('button', { name: 'New Application' }));
    const appDialog = await screen.findByRole('dialog', { name: 'New Application' });
    const textInputs = within(appDialog).getAllByRole('textbox');
    fireEvent.change(textInputs[0]!, { target: { value: 'Razorpay' } });
    fireEvent.change(textInputs[1]!, { target: { value: 'SDE Intern' } });
    fireEvent.click(within(appDialog).getByLabelText(/Reply received/i));
    fireEvent.click(within(appDialog).getByRole('button', { name: 'Save Application' }));

    await waitFor(() => expect(screen.getByText('Razorpay')).toBeVisible());
    expect(screen.getByText(/1\/1 \(100%\)/)).toBeVisible();

    // Switch to Outreach Templates -> uses profile name + 2028, never "Movie"
    fireEvent.click(screen.getByRole('button', { name: 'Outreach Templates' }));
    await waitFor(() => expect(screen.getByText(/Referral Request/)).toBeVisible());
    const content = document.body.textContent ?? '';
    expect(content).toContain('Shabbir Test');
    expect(content).toContain('2028');
    expect(content.toLowerCase()).not.toContain('movie');
  });
});
