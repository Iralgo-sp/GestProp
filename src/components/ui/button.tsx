import { Slot } from '@radix-ui/react-slot';
import type { ButtonHTMLAttributes, CSSProperties } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size    = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:  Variant;
  size?:     Size;
  asChild?:  boolean;
  className?: string;
}

const sizeStyle: Record<Size, CSSProperties> = {
  sm: { padding: '6px 14px',  fontSize: '13px' },
  md: { padding: '8px 16px',  fontSize: '13px' },
  lg: { padding: '10px 20px', fontSize: '14px' },
};

const baseStyle: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  gap: '6px', borderRadius: '6px', fontWeight: 600,
  cursor: 'pointer', border: '1px solid transparent',
  fontFamily: 'inherit', transition: 'background .15s, box-shadow .1s, transform .05s',
  whiteSpace: 'nowrap', userSelect: 'none',
};

function variantStyle(v: Variant): CSSProperties {
  switch (v) {
    case 'primary':
      return {
        background: 'linear-gradient(180deg, color-mix(in srgb, var(--color-primary-btn) 65%, white), color-mix(in srgb, var(--color-primary-btn) 80%, black) 100%)',
        color: 'white',
        borderColor: 'color-mix(in srgb, var(--color-primary-btn) 65%, black)',
        boxShadow: '0 1px 0 rgba(255,255,255,.5) inset, 0 4px 8px rgba(0,0,0,.32), 0 1px 2px rgba(0,0,0,.2)',
      };
    case 'secondary':
      return {
        background: 'linear-gradient(180deg, color-mix(in srgb, var(--color-surface) 80%, white 20%), color-mix(in srgb, var(--color-surface) 85%, black 15%))',
        color: 'var(--color-text)',
        borderColor: 'color-mix(in srgb, var(--color-border) 60%, black 15%)',
        boxShadow: '0 1px 0 rgba(255,255,255,.7) inset, 0 3px 6px rgba(0,0,0,.16), 0 1px 2px rgba(0,0,0,.1)',
        fontWeight: 500,
      };
    case 'ghost':
      return {
        background: 'transparent', color: 'var(--color-muted)',
        borderColor: 'transparent', boxShadow: 'none', fontWeight: 500,
      };
    case 'danger':
      return {
        background: 'linear-gradient(180deg, color-mix(in srgb, var(--color-danger) 65%, white), color-mix(in srgb, var(--color-danger) 80%, black) 100%)',
        color: 'white',
        borderColor: 'color-mix(in srgb, var(--color-danger) 65%, black)',
        boxShadow: '0 1px 0 rgba(255,255,255,.4) inset, 0 3px 6px rgba(0,0,0,.24)',
      };
  }
}

export function Button({
  variant  = 'secondary',
  size     = 'md',
  asChild  = false,
  className,
  style,
  children,
  disabled,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : 'button';

  function handleMouseEnter(e: React.MouseEvent<HTMLButtonElement>) {
    if (disabled) return;
    const el = e.currentTarget;
    if (variant === 'primary') {
      el.style.background = 'linear-gradient(180deg, color-mix(in srgb, var(--color-primary-btn-h) 65%, white), color-mix(in srgb, var(--color-primary-btn-h) 80%, black) 100%)';
    } else if (variant === 'secondary') {
      el.style.background = 'linear-gradient(180deg, var(--color-bg), color-mix(in srgb, var(--color-bg) 90%, black 10%))';
    } else if (variant === 'ghost') {
      el.style.background = 'color-mix(in srgb, var(--color-border) 50%, transparent)';
      el.style.color = 'var(--color-text)';
    }
  }

  function handleMouseLeave(e: React.MouseEvent<HTMLButtonElement>) {
    if (disabled) return;
    const el = e.currentTarget;
    Object.assign(el.style, variantStyle(variant));
  }

  function handleMouseDown(e: React.MouseEvent<HTMLButtonElement>) {
    if (disabled) return;
    const el = e.currentTarget;
    if (variant === 'primary' || variant === 'danger') {
      el.style.boxShadow = '0 1px 4px rgba(0,0,0,.45) inset';
      el.style.transform = 'translateY(2px)';
    } else if (variant === 'secondary') {
      el.style.boxShadow = '0 1px 4px rgba(0,0,0,.25) inset';
      el.style.transform = 'translateY(2px)';
    }
  }

  function handleMouseUp(e: React.MouseEvent<HTMLButtonElement>) {
    if (disabled) return;
    const el = e.currentTarget;
    Object.assign(el.style, variantStyle(variant));
    el.style.transform = '';
  }

  return (
    <Comp
      className={className}
      disabled={disabled}
      style={{
        ...baseStyle,
        ...variantStyle(variant),
        ...sizeStyle[size],
        ...(disabled ? { opacity: 0.6, cursor: 'not-allowed', pointerEvents: 'none' } : {}),
        ...style,
      }}
      onMouseEnter={!asChild ? handleMouseEnter : undefined}
      onMouseLeave={!asChild ? handleMouseLeave : undefined}
      onMouseDown={!asChild ? handleMouseDown : undefined}
      onMouseUp={!asChild ? handleMouseUp : undefined}
      {...props}
    >
      {children}
    </Comp>
  );
}
