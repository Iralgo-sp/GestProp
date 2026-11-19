import { useState } from 'react';
import type { InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const labelStyle: React.CSSProperties = {
  fontSize: '11px', fontWeight: 600, textTransform: 'uppercase',
  letterSpacing: '.04em', color: 'var(--color-muted)',
  display: 'block', marginBottom: '4px',
};

const inputBaseClass = [
  'w-full rounded border outline-none',
  'bg-[var(--color-surface)] text-[var(--color-text)]',
  'border-[var(--color-border)]',
  'placeholder:text-[var(--color-muted)]',
  'focus:border-[var(--color-accent)]',
  'disabled:cursor-not-allowed disabled:opacity-50',
].join(' ');

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?:   string;
  error?:   string;
  hint?:    string;
}

export function Input({ label, error, hint, className, id, style, ...props }: InputProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '_');
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {label && (
        <label htmlFor={inputId} style={labelStyle}>
          {label}
          {props.required && <span style={{ color: 'var(--color-danger)', marginLeft: '2px' }}>*</span>}
        </label>
      )}
      <input
        id={inputId}
        autoComplete="off"
        className={cn(
          inputBaseClass,
          error && 'border-[var(--color-danger)]',
          className,
        )}
        style={{
          height: '32px', fontSize: '13px',
          paddingLeft: '10px', paddingRight: '10px',
          boxShadow: '0 0 0 0 transparent',
          transition: 'border-color .12s, box-shadow .12s',
          ...style,
        }}
        onFocus={e => {
          e.currentTarget.style.boxShadow = '0 0 0 3px color-mix(in srgb, var(--color-accent) 20%, transparent)';
        }}
        onBlur={e => {
          e.currentTarget.style.boxShadow = '0 0 0 0 transparent';
        }}
        {...props}
      />
      {error && <p style={{ fontSize: '11px', color: 'var(--color-danger)', marginTop: '3px' }}>{error}</p>}
      {hint && !error && <p style={{ fontSize: '11px', color: 'var(--color-muted)', marginTop: '3px' }}>{hint}</p>}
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
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {label && (
        <label htmlFor={inputId} style={labelStyle}>
          {label}
          {props.required && <span style={{ color: 'var(--color-danger)', marginLeft: '2px' }}>*</span>}
        </label>
      )}
      <textarea
        id={inputId}
        autoComplete="off"
        className={cn(
          'w-full resize-none rounded border outline-none',
          'bg-[var(--color-surface)] text-[var(--color-text)]',
          'border-[var(--color-border)] placeholder:text-[var(--color-muted)]',
          'focus:border-[var(--color-accent)]',
          error && 'border-[var(--color-danger)]',
          className,
        )}
        style={{
          fontSize: '13px', paddingLeft: '10px', paddingRight: '10px',
          paddingTop: '7px', paddingBottom: '7px',
          boxShadow: '0 0 0 0 transparent',
          transition: 'border-color .12s, box-shadow .12s',
          ...style,
        }}
        rows={props.rows ?? 3}
        onFocus={e => {
          e.currentTarget.style.boxShadow = '0 0 0 3px color-mix(in srgb, var(--color-accent) 20%, transparent)';
        }}
        onBlur={e => {
          e.currentTarget.style.boxShadow = '0 0 0 0 transparent';
        }}
        {...props}
      />
      {error && <p style={{ fontSize: '11px', color: 'var(--color-danger)', marginTop: '3px' }}>{error}</p>}
    </div>
  );
}

/* ── MoneyInput ── */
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

function parseEurosInput(texto: string): string {
  const t = texto.trim();
  const negativo = t.startsWith('-');
  const limpio = t.replace(/[^\d.,]/g, '');
  if (limpio === '') return '';
  const signo = negativo ? '-' : '';
  if (limpio.includes(',')) {
    return signo + limpio.replace(/\./g, '').replace(',', '.');
  }
  const partes = limpio.split('.');
  if (partes.length > 1 && partes[partes.length - 1].length <= 2) {
    const decimales = partes.pop();
    return signo + partes.join('') + '.' + decimales;
  }
  return signo + limpio.replace(/\./g, '');
}

interface MoneyInputProps {
  label?:      string;
  value:       string;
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
  const [editText, setEditText] = useState<string | null>(null);
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '_');
  const displayValue = editText !== null ? editText : formatEuros(value);

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {label && (
        <label htmlFor={inputId} style={labelStyle}>
          {label}
          {required && <span style={{ color: 'var(--color-danger)', marginLeft: '2px' }}>*</span>}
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
        onFocus={e => {
          setEditText(formatEuros(value));
          e.currentTarget.style.boxShadow = '0 0 0 3px color-mix(in srgb, var(--color-accent) 20%, transparent)';
          onFocus?.();
        }}
        onChange={e => {
          setEditText(e.target.value);
          onChange(parseEurosInput(e.target.value));
        }}
        onBlur={e => {
          setEditText(null);
          e.currentTarget.style.boxShadow = '0 0 0 0 transparent';
          onBlur?.();
        }}
        className={cn(
          inputBaseClass,
          error && 'border-[var(--color-danger)]',
          className,
        )}
        style={{
          height: '32px', fontSize: '13px',
          paddingLeft: '10px', paddingRight: '10px',
          boxShadow: '0 0 0 0 transparent',
          transition: 'border-color .12s, box-shadow .12s',
          ...(disabled ? { opacity: 0.5, cursor: 'not-allowed' } : {}),
        }}
      />
      {error && <p style={{ fontSize: '11px', color: 'var(--color-danger)', marginTop: '3px' }}>{error}</p>}
      {hint && !error && <p style={{ fontSize: '11px', color: 'var(--color-muted)', marginTop: '3px' }}>{hint}</p>}
    </div>
  );
}
