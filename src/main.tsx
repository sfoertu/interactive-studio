import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { restoreStoredMedia } from './store/keep';
import { restoreLinks } from './store/links';

// Reconnect media to its clips (both opt-in): linked original files first, then copies kept on this device.
void restoreLinks().finally(restoreStoredMedia);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
