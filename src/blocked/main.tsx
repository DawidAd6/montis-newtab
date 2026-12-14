import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../newtab/styles/index.css';
import { BlockedApp } from './BlockedApp';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <BlockedApp />
    </StrictMode>
  );
}
