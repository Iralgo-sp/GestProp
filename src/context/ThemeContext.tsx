import { createContext, useContext, useEffect, useState } from 'react';

export type Tema =
  | 'oscuro' | 'claro' | 'azul' | 'neutro' | 'engie' | 'bistro'
  | 'desert' | 'forest' | 'cosmos' | 'cadet' | 'rosa';

export const TEMA_LABEL: Record<Tema, string> = {
  oscuro: 'Oscuro',
  claro:  'Claro',
  azul:   'Azul',
  neutro: 'Neutro',
  engie:  'Engie',
  bistro: 'Bistro',
  desert: 'Desert',
  forest: 'Forest',
  cosmos: 'Cosmos',
  cadet:  'Cadet',
  rosa:   'Rosa',
};

// 4 colores representativos de cada tema: [bg, acento, positivo, negativo]
export const TEMA_MUESTRAS: Record<Tema, [string, string, string, string]> = {
  oscuro: ['#0d1117', '#58a6ff', '#3fb950', '#f85149'],
  claro:  ['#EBEEE6', '#303E68', '#2F6B4F', '#A23B2E'],
  azul:   ['#EFF6FF', '#4F46E5', '#166534', '#DC2626'],
  neutro: ['#F2F2F0', '#404040', '#166534', '#9B1C1C'],
  engie:  ['#DDE5E9', '#2D548A', '#5D6739', '#87260E'],
  bistro: ['#F3EAD8', '#5E657B', '#3D6B3A', '#891D1A'],
  desert: ['#EEDCBB', '#294C59', '#2E5A52', '#803828'],
  forest: ['#E8EEE8', '#39703D', '#39703D', '#481718'],
  cosmos: ['#F5F0E4', '#003049', '#2A5F3A', '#780000'],
  cadet:  ['#EAE0CC', '#25344F', '#2A5740', '#632024'],
  rosa:   ['#F7F6D7', '#6E1E3B', '#5A6B28', '#891830'],
};

// En HomeCore compartimos la misma clave que FinLock para sincronizar el tema.
const STORAGE_KEY = import.meta.env.VITE_HOMECORE === '1' ? 'finlock:tema' : 'gestprop_tema';
const TEMA_DEFAULT: Tema = 'oscuro';

function leerTema(): Tema {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v && v in TEMA_LABEL) return v as Tema;
  } catch { /* */ }
  return TEMA_DEFAULT;
}

interface ThemeCtx {
  tema:    Tema;
  setTema: (t: Tema) => void;
}

const Ctx = createContext<ThemeCtx>({ tema: TEMA_DEFAULT, setTema: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [tema, setTemaState] = useState<Tema>(leerTema);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', tema);
    try { localStorage.setItem(STORAGE_KEY, tema); } catch { /* */ }
  }, [tema]);

  return (
    <Ctx.Provider value={{ tema, setTema: setTemaState }}>
      {children}
    </Ctx.Provider>
  );
}

export function useTema() { return useContext(Ctx); }
