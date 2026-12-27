import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import {
  TodayPage,
  JourneyPage,
  ProgressPage,
  PlanPage,
  ApplicationsPage,
  InterviewBankPage,
  SundayReviewPage,
  SettingsPage,
} from './pages/PlaceholderPages';

export function App() {
  return (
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
  );
}

export default App;
