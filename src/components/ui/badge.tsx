type Variant = 'default' | 'ok' | 'warn' | 'danger' | 'muted' | 'brass';

interface BadgeProps {
  variant?: Variant;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

const variantStyle: Record<Variant, React.CSSProperties> = {
  default: {
    background: 'color-mix(in srgb, var(--color-accent) 10%, var(--color-surface))',
    color: 'var(--color-accent)',
    border: '1px solid color-mix(in srgb, var(--color-accent) 35%, var(--color-surface))',
  },
  ok: {
    background: 'color-mix(in srgb, var(--color-ok) 14%, var(--color-surface))',
    color: 'var(--color-ok)',
    border: '1px solid color-mix(in srgb, var(--color-ok) 45%, var(--color-surface))',
  },
  warn: {
    background: 'color-mix(in srgb, var(--color-warn) 14%, var(--color-surface))',
    color: 'var(--color-warn)',
    border: '1px solid color-mix(in srgb, var(--color-warn) 45%, var(--color-surface))',
  },
  danger: {
    background: 'color-mix(in srgb, var(--color-danger) 12%, var(--color-surface))',
    color: 'var(--color-danger)',
    border: '1px solid color-mix(in srgb, var(--color-danger) 40%, var(--color-surface))',
  },
  muted: {
    background: 'color-mix(in srgb, var(--color-border) 50%, var(--color-surface))',
    color: 'var(--color-muted)',
    border: '1px solid var(--color-border)',
  },
  brass: {
    /* "latón": énfasis especial, igual que el badge-cerrada de FinLock */
    background: 'rgba(156,122,60,.14)',
    color: '#9C7A3C',
    border: '1px solid rgba(156,122,60,.55)',
  },
};

export function Badge({ variant = 'default', className, style, children }: BadgeProps) {
  return (
    <span
      className={className}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        gap: '4px', borderRadius: '4px',
        fontSize: '11px', fontWeight: 700,
        letterSpacing: '.04em',
        padding: '2px 7px',
        whiteSpace: 'nowrap',
        lineHeight: '1.4',
        ...variantStyle[variant],
        ...style,
      }}
    >
      {children}
    </span>
  );
}
