import React, { useState } from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { PantallaInicio } from './pages/PantallaInicio';
import { ThemeProvider } from './context/ThemeContext';
import './styles/global.css';

function Root() {
  const [listo, setListo] = useState(false);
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
