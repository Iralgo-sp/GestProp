import { cn } from '@/lib/utils';
import { Slot } from '@radix-ui/react-slot';
import type { ButtonHTMLAttributes, CSSProperties } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size    = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:  Variant;
  size?:     Size;
  asChild?:  boolean;
}

const variantClass: Record<Variant, string> = {
  primary:   'bg-[#1f6feb] hover:bg-[#388bfd] text-white border-transparent',
  secondary: 'bg-[#21262d] hover:bg-[#30363d] text-[#e6edf3] border-[#30363d]',
  ghost:     'bg-transparent hover:bg-[#21262d] text-[#8b949e] hover:text-[#e6edf3] border-transparent',
  danger:    'bg-[#f85149]/10 hover:bg-[#f85149]/20 text-[#f85149] border-[#f85149]/30',
};

const sizeStyle: Record<Size, CSSProperties> = {
  sm: { padding: '10px 28px', fontSize: '14px' },
  md: { padding: '12px 32px', fontSize: '15px' },
  lg: { padding: '14px 40px', fontSize: '16px' },
};

export function Button({
  variant  = 'secondary',
  size     = 'md',
  asChild  = false,
  className,
  style,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return (
    <Comp
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded border font-medium',
        'disabled:opacity-50 disabled:pointer-events-none cursor-pointer',
        variantClass[variant],
        className,
      )}
      style={{ ...sizeStyle[size], ...style }}
      {...props}
    >
      {children}
    </Comp>
  );
}
