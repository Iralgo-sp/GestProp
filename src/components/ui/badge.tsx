import { cn } from '@/lib/utils';

type Variant = 'default' | 'ok' | 'warn' | 'danger' | 'muted';

interface BadgeProps {
  variant?: Variant;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

const variantClass: Record<Variant, string> = {
  default: 'bg-[#1f6feb]/20 text-[#58a6ff] border-[#1f6feb]/40',
  ok:      'bg-[#3fb950]/15 text-[#3fb950] border-[#3fb950]/40',
  warn:    'bg-[#d29922]/15 text-[#d29922] border-[#d29922]/40',
  danger:  'bg-[#f85149]/15 text-[#f85149] border-[#f85149]/40',
  muted:   'bg-[#30363d]/60 text-[#8b949e] border-[#30363d]',
};

export function Badge({ variant = 'default', className, style, children }: BadgeProps) {
  return (
    <span className={cn(
      'inline-flex items-center justify-center gap-1.5 rounded px-1.5 py-0.5 text-[14px] font-medium border',
      variantClass[variant],
      className,
    )} style={style}>
      {children}
    </span>
  );
}
