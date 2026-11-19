import React, { useState } from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { PantallaInicio } from './pages/PantallaInicio';
import { ThemeProvider } from './context/ThemeContext';
import './styles/global.css';

function Root() {
  // En HomeCore la BD siempre está disponible; se abre directamente.
  const IS_HOMECORE = import.meta.env.VITE_HOMECORE === '1';
  const esPopout = new URLSearchParams(window.location.search).has('popout');
  const [listo, setListo] = useState(IS_HOMECORE || esPopout);
  return (
    <ThemeProvider>
      {listo
        ? <HashRouter><App /></HashRouter>
        : <PantallaInicio onAbrir={() => setListo(true)} />
      }
    </ThemeProvider>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
