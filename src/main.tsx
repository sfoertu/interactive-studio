import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { startLibrary } from './store/library';

// Open the project library (and the last project) first; media links and kept copies reconnect after it.
void startLibrary().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
