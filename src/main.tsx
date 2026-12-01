import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import './index.css';
import boardBackground from './assets/board-bg.jpg';

// The stone photo is the background of the whole app.
document.documentElement.style.setProperty('--app-bg', `url(${boardBackground})`);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
