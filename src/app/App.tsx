import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './ErrorBoundary';
import { Shell } from './Shell';
import { useTracker, TrackerProvider } from '../data/Repository';
import { RecoveryScreen } from './RecoveryScreen';
import { ToastProvider } from '../ui/components/Toast';
import { TodayPage } from '../pages/TodayPage';
import { DsaPage } from '../pages/DsaPage';
import { ApplicationsPage } from '../pages/ApplicationsPage';
import { ProgressPage } from '../pages/ProgressPage';
import { PlanPage } from '../pages/PlanPage';
import { SettingsPage } from '../pages/SettingsPage';

export const AppRoutes: React.FC = () => (
  <Routes>
    <Route path="/" element={<Navigate to="/today" replace />} />
    <Route path="/today" element={<TodayPage />} />
    <Route path="/dsa" element={<DsaPage />} />
    <Route path="/applications" element={<ApplicationsPage />} />
    <Route path="/progress" element={<ProgressPage />} />
    <Route path="/plan" element={<PlanPage />} />
    <Route path="/settings" element={<SettingsPage />} />
    <Route path="*" element={<Navigate to="/today" replace />} />
  </Routes>
);

export const AppShellGate: React.FC = () => {
  const { corruptedRecovery, loadError, retryLoad } = useTracker();

  if (corruptedRecovery) {
    return <RecoveryScreen />;
  }

  if (loadError) {
    return (
      <main className="page-content" style={{ maxWidth: 520, paddingTop: 40 }}>
        <section className="card">
          <h1 className="page-title">Unable to load data</h1>
          <p className="muted-text">{loadError}</p>
          <button type="button" className="btn btn-primary" onClick={() => void retryLoad()}>
            Retry
          </button>
        </section>
      </main>
    );
  }

  return (
    <Shell>
      <AppRoutes />
    </Shell>
  );
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <TrackerProvider>
        <ToastProvider>
          <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <AppShellGate />
          </BrowserRouter>
        </ToastProvider>
      </TrackerProvider>
    </ErrorBoundary>
  );
};

export default App;
