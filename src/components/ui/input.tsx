import { cn } from '@/lib/utils';
import { useState } from 'react';
import type { InputHTMLAttributes } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?:   string;
  error?:   string;
  hint?:    string;
}

export function Input({ label, error, hint, className, id, style, ...props }: InputProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '_');
  return (
    <div className="flex flex-col gap-2">
      {label && (
        <label htmlFor={inputId} className="text-[14px] font-medium text-[#8b949e]">
          {label}
          {props.required && <span className="ml-0.5 text-[#f85149]">*</span>}
        </label>
      )}
      <input
        id={inputId}
        autoComplete="off"
        className={cn(
          'h-9 w-full rounded-md border border-[#484f58] bg-[#0d1117] text-[16px] text-[#e6edf3]',
          'placeholder:text-[#484f58] outline-none',
          'focus:border-[#58a6ff] focus:ring-1 focus:ring-[#58a6ff]/30',
          'disabled:cursor-not-allowed disabled:opacity-50',
          error && 'border-[#f85149] focus:border-[#f85149] focus:ring-[#f85149]/30',
          className,
        )}
        style={{ paddingLeft: '12px', paddingRight: '12px', ...style }}
        {...props}
      />
      {error && <p className="text-[14px] text-[#f85149]">{error}</p>}
      {hint && !error && <p className="text-[14px] text-[#484f58]">{hint}</p>}
    </div>
  );
}

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export function Textarea({ label, error, className, id, style, ...props }: TextareaProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '_');
  return (
    <div className="flex flex-col gap-2">
      {label && (
        <label htmlFor={inputId} className="text-[14px] font-medium text-[#8b949e]">
          {label}
          {props.required && <span className="ml-0.5 text-[#f85149]">*</span>}
        </label>
      )}
      <textarea
        id={inputId}
        autoComplete="off"
        className={cn(
          'w-full resize-none rounded-md border border-[#484f58] bg-[#0d1117] py-3',
          'text-[16px] text-[#e6edf3] placeholder:text-[#484f58] outline-none',
          'focus:border-[#58a6ff] focus:ring-1 focus:ring-[#58a6ff]/30',
          error && 'border-[#f85149]',
          className,
        )}
        style={{ paddingLeft: '12px', paddingRight: '12px', ...style }}
        rows={props.rows ?? 3}
        {...props}
      />
      {error && <p className="text-[14px] text-[#f85149]">{error}</p>}
    </div>
  );
}

// ── MoneyInput: importes en euros con separador de miles "." y coma decimal ──
// `type="number"` nativo no puede mostrar "1.234,56" (el navegador solo
// acepta punto decimal, sin separador de miles, con independencia del
// idioma), así que estos campos usan texto libre + formateo propio.

/** "1234.5" / "" → "1.234,50" / "". Formateo manual (sin `toLocaleString`/
 * `Intl`): así no depende de qué datos de idioma traiga incorporados el
 * motor donde corra la app, solo de aritmética y un regex de agrupación. */
function formatEuros(raw: string): string {
  if (raw.trim() === '') return '';
  const n = Number(raw);
  if (Number.isNaN(n)) return raw;
  const negativo = n < 0;
  const abs = Math.abs(n);
  const f3 = abs.toFixed(3);
  const fixed = f3.endsWith('0') ? abs.toFixed(2) : f3;
  const [entero, decimales] = fixed.split('.');
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (negativo ? '-' : '') + conMiles + ',' + decimales;
}

/** Lo que teclea el usuario ("1.234,56", "-50,00", "1234.5"…) → "1234.56"
 * (punto decimal, sin separador de miles, conservando el signo), que es lo
 * que espera el resto de la app (parseFloat, Math.round(x*100), …). Algunos
 * importes son negativos a propósito (p. ej. líneas de descuento). */
function parseEurosInput(texto: string): string {
  const t = texto.trim();
  const negativo = t.startsWith('-');
  const limpio = t.replace(/[^\d.,]/g, '');
  if (limpio === '') return '';
  const signo = negativo ? '-' : '';
  if (limpio.includes(',')) {
    // Coma presente → es el separador decimal; cualquier punto es de miles.
    return signo + limpio.replace(/\./g, '').replace(',', '.');
  }
  // Sin coma: si el último punto tiene como mucho 2 dígitos detrás, es
  // decimal ("1234.5"); si no, son puntos de miles ("1.234" → 1234).
  const partes = limpio.split('.');
  if (partes.length > 1 && partes[partes.length - 1].length <= 2) {
    const decimales = partes.pop();
    return signo + partes.join('') + '.' + decimales;
  }
  return signo + limpio.replace(/\./g, '');
}

interface MoneyInputProps {
  label?:      string;
  value:       string; // numérico con punto decimal, p. ej. "1234.5" o ""
  onChange:    (value: string) => void;
  onFocus?:    () => void;
  onBlur?:     () => void;
  placeholder?: string;
  error?:      string;
  hint?:       string;
  required?:   boolean;
  disabled?:   boolean;
  className?:  string;
  id?:         string;
}

export function MoneyInput({
  label, value, onChange, onFocus, onBlur, placeholder, error, hint, required, disabled, className, id,
}: MoneyInputProps) {
  const [editText, setEditText] = useState<string | null>(null); // null = no se está editando
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '_');
  const displayValue = editText !== null ? editText : formatEuros(value);

  return (
    <div className="flex flex-col gap-2">
      {label && (
        <label htmlFor={inputId} className="text-[14px] font-medium text-[#8b949e]">
          {label}
          {required && <span className="ml-0.5 text-[#f85149]">*</span>}
        </label>
      )}
      <input
        id={inputId}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        disabled={disabled}
        placeholder={placeholder}
        value={displayValue}
        onFocus={() => { setEditText(formatEuros(value)); onFocus?.(); }}
        onChange={e => {
          // El texto en pantalla no se reformatea mientras se escribe (para
          // no saltar el cursor), pero el valor que recibe el padre sí se
          // actualiza en cada pulsación — algunas pantallas (p. ej. el
          // previsualizador de IVA/retención en Gastos) dependen de verlo
          // en vivo, no solo al salir del campo.
          setEditText(e.target.value);
          onChange(parseEurosInput(e.target.value));
        }}
        onBlur={() => {
          setEditText(null);
          onBlur?.();
        }}
        className={cn(
          'h-9 w-full rounded-md border border-[#484f58] bg-[#0d1117] text-[16px] text-[#e6edf3]',
          'placeholder:text-[#484f58] outline-none',
          'focus:border-[#58a6ff] focus:ring-1 focus:ring-[#58a6ff]/30',
          'disabled:cursor-not-allowed disabled:opacity-50',
          error && 'border-[#f85149] focus:border-[#f85149] focus:ring-[#f85149]/30',
          className,
        )}
        style={{ paddingLeft: '12px', paddingRight: '12px' }}
      />
      {error && <p className="text-[14px] text-[#f85149]">{error}</p>}
      {hint && !error && <p className="text-[14px] text-[#484f58]">{hint}</p>}
    </div>
  );
}
