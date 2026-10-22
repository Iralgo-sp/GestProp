import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** "1234" → "1.234" — separador de miles manual (sin `Intl`/`toLocaleString`:
 * no depende de qué datos de idioma traiga incorporados el motor donde corra
 * la app — ver el mismo razonamiento en `formatEuros` de MoneyInput). */
function conSeparadorMiles(entero: string): string {
  return entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Formatea céntimos como euros: 150000 → "1.500,00 €" */
export function eur(centimos: number): string {
  const negativo = centimos < 0;
  const abs = Math.round(Math.abs(centimos));
  const euros = Math.floor(abs / 100);
  const decimales = String(abs % 100).padStart(2, '0');
  return `${negativo ? '-' : ''}${conSeparadorMiles(String(euros))},${decimales} €`;
}

/** Formatea milcéntimos como euros con hasta 3 decimales: 833333 → "833,333 €", 83330 → "83,330 €" */
export function eurMc(milcents: number): string {
  const negativo = milcents < 0;
  const abs = Math.round(Math.abs(milcents));
  const euros = Math.floor(abs / 1000);
  const decimales = String(abs % 1000).padStart(3, '0');
  return `${negativo ? '-' : ''}${conSeparadorMiles(String(euros))},${decimales} €`;
}

/** Formatea centésimas como porcentaje: 2100 → "21 %" */
export function pct(centesimas: number): string {
  const n = centesimas / 100;
  return `${Number.isInteger(n) ? n : n.toFixed(2).replace(/\.?0+$/, '')} %`;
}

/** Formatea fecha ISO a dd-mm-aaaa */
export function fDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.substring(0, 10).split('-');
  return `${d}-${m}-${y}`;
}

/**
 * Último día de un mes "AAAA-MM" como fecha ISO "AAAA-MM-DD", calculado por
 * aritmética pura (sin pasar por Date/toISOString, que desplaza la fecha al
 * convertir a UTC según la zona horaria local y puede dar el día anterior).
 */
export function finDeMes(mesStr: string): string {
  const [anio, mes] = mesStr.split('-').map(Number);
  const bisiesto = (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
  const dias = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const ultimo = dias[mes - 1];
  return `${mesStr}-${String(ultimo).padStart(2, '0')}`;
}

/** Limpia un NIF/CIF quitando espacios, puntos y guiones y lo pone en mayúsculas */
export function cleanNif(v: string): string {
  return v.replace(/[\s.\-]/g, '').toUpperCase();
}

/** Formatea un NIF completo (8 dígitos + letra) como NN.NNN.NNN-L; el resto sin cambios */
export function formatNif(v: string): string {
  const c = cleanNif(v);
  if (/^\d{8}[A-Z]$/.test(c))
    return `${c.slice(0,2)}.${c.slice(2,5)}.${c.slice(5,8)}-${c.slice(8)}`;
  return c;
}

/** Limpia un IBAN quitando espacios y poniendo en mayúsculas */
export function cleanIban(v: string): string {
  return v.replace(/\s+/g, '').toUpperCase();
}

/** Formatea un IBAN en grupos de 4: ES9121000418... → ES91 2100 0418 … */
export function formatIban(v: string | null | undefined): string {
  if (!v) return '';
  return cleanIban(v).replace(/(.{4})/g, '$1 ').trimEnd();
}

/** Diferencia en días entre hoy y una fecha ISO (positivo = futuro) */
export function diasHasta(iso: string): number {
  const hoy  = new Date(); hoy.setHours(0,0,0,0);
  const dest = new Date(iso); dest.setHours(0,0,0,0);
  return Math.round((dest.getTime() - hoy.getTime()) / 86_400_000);
}
