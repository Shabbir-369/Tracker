import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { TrackerProvider } from './data/repository';
import { ToastProvider } from './ui/Toast';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { LogSheet, type LogSheetPrefill } from './components/LogSheet';
import { GlobalSearchSheet } from './components/GlobalSearchSheet';
import { TodayPage } from './pages/TodayPage';
import { DsaPage } from './pages/DsaPage';
import { ApplicationsPage } from './pages/ApplicationsPage';
import { ProgressPage } from './pages/ProgressPage';
import { PlanPage } from './pages/PlanPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  const [logOpen, setLogOpen] = useState(false);
  const [logPrefill, setLogPrefill] = useState<LogSheetPrefill | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  const openLogSheet = (prefill?: LogSheetPrefill) => {
    setLogPrefill(prefill ?? null);
    setLogOpen(true);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openLogSheet();
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <ErrorBoundary>
      <TrackerProvider>
        <ToastProvider>
          <BrowserRouter
            future={{
              v7_startTransition: true,
              v7_relativeSplatPath: true,
            }}
          >
            <AppShell
              onOpenLogSheet={openLogSheet}
              onOpenSearch={() => setSearchOpen(true)}
            >
              <Routes>
                <Route path="/" element={<TodayPage onOpenLogSheet={openLogSheet} />} />
                <Route path="/dsa" element={<DsaPage onOpenLogSheet={openLogSheet} />} />
                <Route path="/dsa/*" element={<Navigate to="/dsa" replace />} />
                <Route path="/applications" element={<ApplicationsPage />} />
                <Route path="/progress" element={<ProgressPage />} />
                <Route path="/plan" element={<PlanPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/journey" element={<Navigate to="/progress" replace />} />
                <Route path="/interview-bank" element={<Navigate to="/plan" replace />} />
                <Route path="/sunday-review" element={<Navigate to="/" replace />} />
              </Routes>
              {logOpen && (
                <LogSheet
                  open={logOpen}
                  prefill={logPrefill}
                  onClose={() => setLogOpen(false)}
                />
              )}
              <GlobalSearchSheet
                open={searchOpen}
                onClose={() => setSearchOpen(false)}
                onSelectProblem={(p) =>
                  openLogSheet({
                    kind: 'dsa',
                    problemId: p.problemId,
                    problemName: p.problemName,
                    topicId: p.topicId,
                    subtopicId: p.subtopicId,
                    url: p.link,
                  })
                }
              />
            </AppShell>
          </BrowserRouter>
        </ToastProvider>
      </TrackerProvider>
    </ErrorBoundary>
  );
}

export default App;
