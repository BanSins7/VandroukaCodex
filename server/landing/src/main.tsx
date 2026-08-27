import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './i18n';
import CmsSiteContentProvider from './components/CmsSiteContentProvider.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CmsSiteContentProvider>
      <App />
    </CmsSiteContentProvider>
  </StrictMode>,
);
