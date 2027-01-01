import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './ErrorBoundary';
import { Shell } from './Shell';
import { TrackerProvider } from '../data/Repository';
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

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <TrackerProvider>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Shell>
            <AppRoutes />
          </Shell>
        </BrowserRouter>
      </TrackerProvider>
    </ErrorBoundary>
  );
};

export default App;
