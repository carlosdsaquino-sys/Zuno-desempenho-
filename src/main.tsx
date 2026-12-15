import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
import { AppProvider } from '@/context/AppContext';
import { DialogProvider } from '@/components/DialogProvider';
import { Toaster } from '@/components/ui';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AppProvider>
        <DialogProvider>
          <App />
          <Toaster />
        </DialogProvider>
      </AppProvider>
    </BrowserRouter>
  </StrictMode>
);
