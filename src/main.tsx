import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ConfigErrorScreen } from './components/ConfigErrorScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SUPABASE_CONFIGURED } from './lib/supabase';
import { VerifyPassportPage } from './pages/VerifyPassportPage';
import './index.css';

const normalizedPath = window.location.pathname.replace(/\/+$/, '') || '/';
const isVerifyRoute = normalizedPath === '/verify';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {!SUPABASE_CONFIGURED ? (
        <ConfigErrorScreen isVerifyRoute={isVerifyRoute} />
      ) : isVerifyRoute ? (
        <VerifyPassportPage />
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </StrictMode>,
);

// Installable PWA: register the offline-shell service worker in production builds only.
if (SUPABASE_CONFIGURED && import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker is an enhancement; the app works without it.
    });
  });
}
