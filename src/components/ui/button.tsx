import { cn } from '@/lib/utils';
import { Slot } from '@radix-ui/react-slot';
import type { ButtonHTMLAttributes } from 'react';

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

const sizeClass: Record<Size, string> = {
  sm: 'h-8 px-[20px] text-[13px]',
  md: 'h-9 px-[22px] text-[14px]',
  lg: 'h-10 px-[24px] text-[14px]',
};

export function Button({
  variant  = 'secondary',
  size     = 'md',
  asChild  = false,
  className,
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
        sizeClass[size],
        className,
      )}
      {...props}
    >
      {children}
    </Comp>
  );
}
