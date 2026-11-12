import React from 'react';
import ReactDOM from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import App from './App.jsx';
import AcademyApp from './academy/AcademyApp.jsx';
import SingularBoard from './pages/SingularBoard.jsx';
import SingleDashboard from './pages/SingleDashboard.jsx';
import './styles/index.css';

// Service Worker Registration - PRODUCTION ONLY
if (import.meta.env.PROD) {
  window.addEventListener('load', () => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/service-worker.js')
        .then((registration) => {
          console.log('SW registered: ', registration);
        })
        .catch((registrationError) => {
          console.log('SW registration failed: ', registrationError);
        });
      // Listen for update found and reload
      registration.addEventListener('updatefound', () => {
        const installingWorker = registration.installing;
        installingWorker.addEventListener('statechange', () => {
          if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
            // At this point, the new content has been served.
            // Show update available prompt - reload the page
            console.log('New content available; reloading page.');
            window.location.reload();
          }
        });
      });
    }
  });
}

// /kids is the student entry point; it renders the Academy landing screen.
const academyPaths = ['/academy', '/kids', '/privacy', '/terms', '/support'];
const pathname = typeof window !== 'undefined' ? window.location.pathname.replace(/\/+$/, '') : '';
const isAcademy =
  academyPaths.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
// Public beginner DEMO surface; no auth gate, no real market data.
const isSingularBoard =
  pathname === '/singular-board' || pathname.startsWith('/singular-board/');
// Public PRO MAX demo dashboard; no auth gate, no real market data.
const isSingleDashboard =
  pathname === '/single-dashboard' || pathname.startsWith('/single-dashboard/');

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {isSingleDashboard ? <SingleDashboard /> : isSingularBoard ? <SingularBoard /> : isAcademy ? <AcademyApp /> : <App />}
    <Analytics />
    <SpeedInsights />
  </React.StrictMode>
);
