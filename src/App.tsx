import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { TodayPage } from './pages/TodayPage';
import { DsaPage } from './pages/DsaPage';
import { PlanPage } from './pages/PlanPage';
import { ApplicationsPage } from './pages/ApplicationsPage';
import { PlaceholderPage } from './pages/PlaceholderPage';

export const App: React.FC = () => (
  <Shell>
    <Routes>
      <Route path="/" element={<Navigate to="/today" replace />} />
      <Route path="/today" element={<TodayPage />} />
      <Route path="/dsa" element={<DsaPage />} />
      <Route path="/plan" element={<PlanPage />} />
      <Route path="/applications" element={<ApplicationsPage />} />
      <Route path="/progress" element={<PlaceholderPage title="Progress" step="Step 7" />} />
      <Route path="/settings" element={<PlaceholderPage title="Settings" step="Step 7" />} />
      <Route path="*" element={<Navigate to="/today" replace />} />
    </Routes>
  </Shell>
);
