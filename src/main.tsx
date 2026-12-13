import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { BRAND } from './config/branding';
import { cleanReloadParam, installPreloadErrorHandler } from './lib/chunkReload';
import { registerOffline } from './lib/offline';

document.title = BRAND.name;
cleanReloadParam();
installPreloadErrorHandler();
// Offline shell (production only); a failure here never affects startup.
void registerOffline();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
