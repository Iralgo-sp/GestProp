import { createContext, useContext, useEffect, useState } from 'react';

export type PaletaId =
  | 'oscuro' | 'intermedio' | 'claro'
  | 'fiery-ocean' | 'olive-garden' | 'earthy-green'
  | 'autum-harvest' | 'leafy-green' | 'soft-lavender'
  | 'antique-rose' | 'ocean-breeze' | 'deep-sea';

export type Tema = PaletaId;

export const PALETA_LABEL: Record<PaletaId, string> = {
  'oscuro':        'Oscuro',
  'intermedio':    'Intermedio',
  'claro':         'Claro',
  'fiery-ocean':   'Fiery Ocean',
  'olive-garden':  'Olive Garden',
  'earthy-green':  'Earthy Green',
  'autum-harvest': 'Autum Harvest',
  'leafy-green':   'Leafy Green',
  'soft-lavender': 'Soft Lavender',
  'antique-rose':  'Antique Rose',
  'ocean-breeze':  'Ocean Breeze',
  'deep-sea':      'Deep Sea',
};

export const TEMA_LABEL = PALETA_LABEL;

// 5 colores representativos de cada paleta: [bg, sidebar, borde, acento, texto]
export const PALETA_MUESTRAS: Record<PaletaId, string[]> = {
  'oscuro':        ['#0f1117', '#161b22', '#30363d', '#58a6ff', '#e6edf3'],
  'intermedio':    ['#1f2937', '#283548', '#3b4f65', '#58a6ff', '#d1d9e1'],
  'claro':         ['#e8eaed', '#f0f1f3', '#adb2ba', '#0969da', '#1a1d21'],
  'fiery-ocean':   ['#001f32', '#003049', '#2a6a8a', '#7db3d0', '#fdf0d5'],
  'olive-garden':  ['#1e2912', '#283618', '#4a5a2a', '#dda15e', '#fefae0'],
  'earthy-green':  ['#1e2b30', '#2f3e46', '#52796f', '#97bca3', '#cad2c5'],
  'autum-harvest': ['#2a1810', '#432818', '#7a4a2a', '#bb9457', '#ffe6a7'],
  'leafy-green':   ['#0c1f0c', '#132a13', '#31572c', '#90a955', '#ecf39e'],
  'soft-lavender': ['#181828', '#22223b', '#4a4e69', '#c9ada7', '#f2e9e4'],
  'antique-rose':  ['#f9eae1', '#f0ddd0', '#d1be9c', '#7d4f50', '#2a1a1a'],
  'ocean-breeze':  ['#010138', '#03045e', '#0077b6', '#00b4d8', '#caf0f8'],
  'deep-sea':      ['#0a0e18', '#0d1321', '#3e5c76', '#5a8ab0', '#f0ebd8'],
};

// ── Helpers de color ─────────────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '').slice(0, 6);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b]
    .map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0'))
    .join('');
}

function blend(c1: string, c2: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(c1);
  const [r2, g2, b2] = hexToRgb(c2);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

function lighten(hex: string, amt: number): string {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(r + amt, g + amt, b + amt);
}

// Luminancia relativa WCAG 2.1
function luminance(hex: string): number {
  return hexToRgb(hex).reduce((acc, v, i) => {
    const c = v / 255;
    const lin = c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    return acc + lin * [0.2126, 0.7152, 0.0722][i];
  }, 0);
}

function contrastRatio(c1: string, c2: string): number {
  const l1 = luminance(c1), l2 = luminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// Devuelve el candidato con mayor contraste contra bg; cae en blanco/negro si ninguno alcanza 4.5
function mejorTexto(bg: string, candidatos: string[]): string {
  let best = candidatos[0], bestRatio = 0;
  for (const c of candidatos) {
    const r = contrastRatio(bg, c);
    if (r > bestRatio) { bestRatio = r; best = c; }
  }
  if (bestRatio < 4.5) {
    return contrastRatio(bg, '#ffffff') > contrastRatio(bg, '#111111') ? '#f0f0f0' : '#111111';
  }
  return best;
}

// Rotar array de muestras circularmente
export function rotarMuestras(muestras: string[], offset: number): string[] {
  if (offset === 0) return muestras;
  const n = muestras.length;
  const o = ((offset % n) + n) % n;
  return [...muestras.slice(o), ...muestras.slice(0, o)];
}

const CSS_VARS = [
  '--color-bg', '--color-sidebar', '--color-surface', '--color-surface2',
  '--color-border', '--color-text', '--color-muted', '--color-accent', '--color-accent-h', '--color-accent-bg',
];

function aplicar(id: PaletaId, offset: number) {
  const el = document.documentElement;
  CSS_VARS.forEach(v => el.style.removeProperty(v));
  el.setAttribute('data-theme', id);

  if (offset > 0) {
    // Con rotación: recalcular todas las vars a partir de los colores rotados
    const rot = rotarMuestras(PALETA_MUESTRAS[id], offset);
    const [bg, sidebar, border, accent] = rot;
    el.style.setProperty('--color-bg',       bg);
    el.style.setProperty('--color-sidebar',  sidebar);
    el.style.setProperty('--color-surface',  blend(bg, sidebar, 0.5));
    el.style.setProperty('--color-surface2', blend(sidebar, border, 0.35));
    el.style.setProperty('--color-border',   border);
    el.style.setProperty('--color-accent',   accent);
    el.style.setProperty('--color-accent-h',  lighten(accent, 20));
    const [ar, ag, ab] = hexToRgb(accent);
    el.style.setProperty('--color-accent-bg', `rgba(${ar}, ${ag}, ${ab}, 0.15)`);
  }

  // Siempre: leer el bg resultante y garantizar contraste mínimo en texto
  // getComputedStyle fuerza recálculo de cascade, recogiendo vars inline o de stylesheet
  const cs      = getComputedStyle(el);
  const bgFinal = (cs.getPropertyValue('--color-bg').trim()    || PALETA_MUESTRAS[id][0]);
  const txOrig  = (cs.getPropertyValue('--color-text').trim()  || PALETA_MUESTRAS[id][4]);
  const muOrig  = (cs.getPropertyValue('--color-muted').trim() || '#8b949e');

  const textColor  = mejorTexto(bgFinal, [txOrig,  '#f0f0f0', '#e6edf3', '#111111', '#1a1a1a']);
  const mutedColor = mejorTexto(bgFinal, [muOrig,  '#aaaaaa', '#8b949e', '#555555']);

  el.style.setProperty('--color-text',  textColor);
  el.style.setProperty('--color-muted', mutedColor);
}

// ── Contexto ─────────────────────────────────────────────────────────

interface ThemeCtx {
  tema:       PaletaId;
  siguiente:  () => void;
  setTema:    (t: PaletaId) => void;
  rotaciones: Record<string, number>;
  rotar:      (id: PaletaId) => void;
}

const Ctx = createContext<ThemeCtx>({
  tema: 'oscuro', siguiente: () => {}, setTema: () => {},
  rotaciones: {}, rotar: () => {},
});

const CICLO_CLASICO: PaletaId[] = ['oscuro', 'intermedio', 'claro'];

function leerTema(): PaletaId {
  try {
    const v = localStorage.getItem('gestprop_tema');
    if (v && v in PALETA_LABEL) return v as PaletaId;
  } catch { /* */ }
  return 'oscuro';
}

function leerRotaciones(): Record<string, number> {
  try {
    const v = localStorage.getItem('gestprop_rotaciones');
    return v ? JSON.parse(v) : {};
  } catch { return {}; }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [{ tema, rotaciones }, setEstado] = useState(() => {
    const t = leerTema();
    const r = leerRotaciones();
    aplicar(t, r[t] ?? 0);
    return { tema: t as PaletaId, rotaciones: r as Record<string, number> };
  });

  useEffect(() => {
    aplicar(tema, rotaciones[tema] ?? 0);
  }, [tema, rotaciones]);

  const cambiarTema = (next: PaletaId) => {
    setEstado(prev => ({ ...prev, tema: next }));
    try { localStorage.setItem('gestprop_tema', next); } catch { /* */ }
  };

  const siguiente = () => {
    const idx = CICLO_CLASICO.indexOf(tema as PaletaId);
    if (idx === -1) cambiarTema('oscuro');
    else cambiarTema(CICLO_CLASICO[(idx + 1) % CICLO_CLASICO.length]);
  };

  const rotar = (id: PaletaId) => {
    const n    = PALETA_MUESTRAS[id].length;
    const next = ((rotaciones[id] ?? 0) + 1) % n;
    const newRot = { ...rotaciones, [id]: next };
    setEstado(prev => ({ ...prev, rotaciones: newRot }));
    try { localStorage.setItem('gestprop_rotaciones', JSON.stringify(newRot)); } catch { /* */ }
  };

  return (
    <Ctx.Provider value={{ tema, siguiente, setTema: cambiarTema, rotaciones, rotar }}>
      {children}
    </Ctx.Provider>
  );
}

export function useTema() { return useContext(Ctx); }
