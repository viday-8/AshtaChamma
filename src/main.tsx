import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { installErrorReporting } from './diagnostics/errors';
import './index.css';
import boardBackground from './assets/board-bg.jpg';

// The stone photo is the background of the whole app.
document.documentElement.style.setProperty('--app-bg', `url(${boardBackground})`);

// Use the area that is really visible: mobile address bars can show or hide, and 100vh ignores that.
function syncAppHeight() {
  const h = window.visualViewport?.height ?? window.innerHeight;
  document.documentElement.style.setProperty('--app-h', `${h}px`);
  document.documentElement.style.setProperty('--u', `${h / 100}px`);
}
syncAppHeight();
window.addEventListener('resize', syncAppHeight);
window.visualViewport?.addEventListener('resize', syncAppHeight);
window.visualViewport?.addEventListener('scroll', syncAppHeight);
window.addEventListener('orientationchange', syncAppHeight);

installErrorReporting();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
