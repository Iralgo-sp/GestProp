import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Formatea céntimos como euros: 150000 → "1.500,00 €" */
export function eur(centimos: number): string {
  return new Intl.NumberFormat('es-ES', {
    style:    'currency',
    currency: 'EUR',
  }).format(centimos / 100);
}

/** Formatea centésimas como porcentaje: 2100 → "21 %" */
export function pct(centesimas: number): string {
  const n = centesimas / 100;
  return `${Number.isInteger(n) ? n : n.toFixed(2).replace(/\.?0+$/, '')} %`;
}

/** Formatea fecha ISO a dd/mm/aaaa */
export function fDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.substring(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** Diferencia en días entre hoy y una fecha ISO (positivo = futuro) */
export function diasHasta(iso: string): number {
  const hoy  = new Date(); hoy.setHours(0,0,0,0);
  const dest = new Date(iso); dest.setHours(0,0,0,0);
  return Math.round((dest.getTime() - hoy.getTime()) / 86_400_000);
}
