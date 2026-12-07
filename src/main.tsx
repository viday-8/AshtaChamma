import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { installErrorReporting } from './diagnostics/errors';
import './index.css';
import boardBackground from './assets/board-bg.jpg';

// The stone photo is the background of the whole app.
document.documentElement.style.setProperty('--app-bg', `url(${boardBackground})`);

// The app always fits the area that is really visible (the page between the browser's top and bottom bars).
// Modern browsers do this by themselves with the dvh unit (see :root in index.css), which follows the bars as they
// show and hide and ignores pinch-zoom. Only an old browser without dvh falls back to measuring it here.
const supportsDvh = typeof CSS !== 'undefined' && CSS.supports?.('height', '100dvh');
if (!supportsDvh) {
  const syncAppHeight = () => {
    const h = window.innerHeight;
    document.documentElement.style.setProperty('--app-h', `${h}px`);
    document.documentElement.style.setProperty('--u', `${h / 100}px`);
  };
  syncAppHeight();
  window.addEventListener('resize', syncAppHeight);
  window.addEventListener('orientationchange', syncAppHeight);
}

installErrorReporting();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
