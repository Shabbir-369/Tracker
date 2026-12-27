import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { TrackerProvider } from './data/repository';
import { Shell } from './components/Shell';
import { QuickLogModal } from './components/QuickLogModal';
import { TodayPage } from './pages/TodayPage';
import { JourneyPage } from './pages/JourneyPage';
import { ProgressPage } from './pages/ProgressPage';
import { PlanPage } from './pages/PlanPage';
import { ApplicationsPage } from './pages/ApplicationsPage';
import { InterviewBankPage } from './pages/InterviewBankPage';
import { SundayReviewPage } from './pages/SundayReviewPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  const [quickOpen, setQuickOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <TrackerProvider>
      <BrowserRouter>
        <Shell onOpenQuickLog={() => setQuickOpen(true)}>
          <Routes>
            <Route path="/" element={<TodayPage />} />
            <Route path="/journey" element={<JourneyPage />} />
            <Route path="/progress" element={<ProgressPage />} />
            <Route path="/plan" element={<PlanPage />} />
            <Route path="/applications" element={<ApplicationsPage />} />
            <Route path="/interview-bank" element={<InterviewBankPage />} />
            <Route path="/sunday-review" element={<SundayReviewPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
          <QuickLogModal open={quickOpen} onClose={() => setQuickOpen(false)} />
        </Shell>
      </BrowserRouter>
    </TrackerProvider>
  );
}

export default App;
