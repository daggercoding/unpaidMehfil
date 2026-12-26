/**
 * Application entry point.
 * Wraps the app in ThemeProvider (Dark / Light / Custom CSS tokens) and
 * PlayerProvider (single HTML5 audio engine + IndexedDB library state).
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { PlayerProvider } from './context/PlayerContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <PlayerProvider>
        <App />
      </PlayerProvider>
    </ThemeProvider>
  </StrictMode>
);
