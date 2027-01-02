import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { StoreProvider } from './data/store';
import { ErrorBoundary } from './components/ErrorBoundary';
import { buildScenarioPreview, type ScenarioId } from './data/scenarios';
import './index.css';

const VALID_SCENARIOS: ScenarioId[] = ['day-one', 'on-track', 'behind', 'gap', 'all-done', 'dsa-demo', 'apps-demo', 'progress-demo'];

function getPreviewScenario() {
  const allow =
    import.meta.env.DEV ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === 'localhost';
  if (!allow) return undefined;
  const raw = new URLSearchParams(window.location.search).get('scenario');
  if (raw && VALID_SCENARIOS.includes(raw as ScenarioId)) {
    return buildScenarioPreview(raw as ScenarioId);
  }
  return undefined;
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

const previewData = getPreviewScenario();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <StoreProvider previewData={previewData}>
          <App />
        </StoreProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>
);
