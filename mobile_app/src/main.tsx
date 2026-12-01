import React from 'react';
import ReactDOM from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import App from './App';
import './index.css';
import { startWebAnalytics } from './analytics/runtime';

import { assetUrl } from './utils/assets';

startWebAnalytics();

const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
      <Analytics />
    </React.StrictMode>
  );
}

// Register PWA Service Worker for offline iOS/Web caching
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const swPath = assetUrl('sw.js');
    navigator.serviceWorker.register(swPath).catch((err) => {
      console.warn('ServiceWorker registration failed: ', err);
    });
  });
}
