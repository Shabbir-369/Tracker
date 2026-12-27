import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { TrackerProvider } from './data/repository';
import { Shell } from './components/Shell';
import { TodayPage } from './pages/TodayPage';
import { SettingsPage } from './pages/SettingsPage';
import { JourneyPage } from './pages/JourneyPage';
import { PlanPage } from './pages/PlanPage';
import {
  ProgressPage,
  ApplicationsPage,
  InterviewBankPage,
  SundayReviewPage,
} from './pages/PlaceholderPages';

export function App() {
  return (
    <TrackerProvider>
      <BrowserRouter>
        <Shell>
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
        </Shell>
      </BrowserRouter>
    </TrackerProvider>
  );
}

export default App;
