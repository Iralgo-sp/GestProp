import { ChevronDown } from 'lucide-react';
import type { SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const labelStyle: React.CSSProperties = {
  fontSize: '11px', fontWeight: 600, textTransform: 'uppercase',
  letterSpacing: '.04em', color: 'var(--color-muted)',
  display: 'block', marginBottom: '4px',
};

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?:    string;
  error?:    string;
  children:  React.ReactNode;
}

export function Select({ label, error, className, id, children, style, ...props }: SelectProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '_');
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {label && (
        <label htmlFor={inputId} style={labelStyle}>
          {label}
          {props.required && <span style={{ color: 'var(--color-danger)', marginLeft: '2px' }}>*</span>}
        </label>
      )}
      <div style={{ position: 'relative' }}>
        <select
          id={inputId}
          className={cn(
            'w-full appearance-none rounded border outline-none cursor-pointer',
            'bg-[var(--color-surface)] text-[var(--color-text)]',
            'border-[var(--color-border)]',
            'focus:border-[var(--color-accent)]',
            'disabled:cursor-not-allowed disabled:opacity-50',
            error && 'border-[var(--color-danger)]',
            className,
          )}
          style={{
            height: '32px', fontSize: '13px',
            paddingLeft: '10px', paddingRight: '28px',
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
        >
          {children}
        </select>
        <ChevronDown
          size={14}
          style={{
            position: 'absolute', right: '8px', top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--color-muted)', pointerEvents: 'none',
          }}
        />
      </div>
      {error && <p style={{ fontSize: '11px', color: 'var(--color-danger)', marginTop: '3px' }}>{error}</p>}
    </div>
  );
}

export function SelectOption({ value, children }: { value: string; children: React.ReactNode }) {
  return <option value={value}>{children}</option>;
}
