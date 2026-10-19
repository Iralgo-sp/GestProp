import { createContext, useContext, useEffect, useState } from 'react';

export type Tema = 'oscuro' | 'intermedio' | 'claro';

const CICLO: Tema[] = ['oscuro', 'intermedio', 'claro'];

export const TEMA_LABEL: Record<Tema, string> = {
  oscuro:     'Oscuro',
  intermedio: 'Intermedio',
  claro:      'Claro',
};

interface ThemeCtx {
  tema:     Tema;
  siguiente:      () => void;
  setTema:  (t: Tema) => void;
}

const Ctx = createContext<ThemeCtx>({ tema: 'oscuro', siguiente: () => {}, setTema: () => {} });

function leerTema(): Tema {
  try {
    const v = localStorage.getItem('gestprop_tema');
    if (v === 'oscuro' || v === 'intermedio' || v === 'claro') return v;
  } catch { /* */ }
  return 'oscuro';
}

function aplicar(tema: Tema) {
  const el = document.documentElement;
  if (tema === 'oscuro') {
    el.removeAttribute('data-theme');
  } else {
    el.setAttribute('data-theme', tema);
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [tema, setTema] = useState<Tema>(() => {
    const t = leerTema();
    aplicar(t);
    return t;
  });

  useEffect(() => { aplicar(tema); }, [tema]);

  const cambiar = (next: Tema) => {
    setTema(next);
    try { localStorage.setItem('gestprop_tema', next); } catch { /* */ }
  };

  const siguiente = () => {
    const idx = CICLO.indexOf(tema);
    cambiar(CICLO[(idx + 1) % CICLO.length]);
  };

  return <Ctx.Provider value={{ tema, siguiente, setTema: cambiar }}>{children}</Ctx.Provider>;
}

export function useTema() { return useContext(Ctx); }
