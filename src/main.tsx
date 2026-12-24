import './utils/installation'; // en premier : capte la proposition d'installation du navigateur
import React from 'react';
import ReactDOM from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import App from './App';
import './index.css';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DialogProvider } from './components/ui/DialogProvider';
import { listenForElectronDeepLinks } from './services/electronDeepLink';
import { appliquerTheme, lireTheme } from './utils/theme';
import { InstallPrompt } from './components/InstallPrompt';

appliquerTheme(lireTheme());

// N'a d'effet que dans l'app desktop installée (voir electronDeepLink.ts) — ne fait rien dans
// le navigateur.
listenForElectronDeepLinks();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* reducedMotion="user" : si le système demande moins d'animations, framer-motion
        supprime déplacements et mises à l'échelle et ne garde que les fondus. */}
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <DialogProvider>
          <App />
          <InstallPrompt />
        </DialogProvider>
      </ErrorBoundary>
    </MotionConfig>
  </React.StrictMode>
);
