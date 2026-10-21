import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';

type Variant = 'default' | 'ok' | 'warn' | 'danger';

interface KpiCardProps {
  label:      string;
  value:      string | number;
  sub?:       string;
  icon:       LucideIcon;
  variant?:   Variant;
  className?: string;
  onClick?:   () => void;
}

const variantStyles: Record<Variant, { icon: string; ring: string }> = {
  default: { icon: 'text-[#58a6ff] bg-[#1f6feb]/15', ring: '' },
  ok:      { icon: 'text-[#3fb950] bg-[#3fb950]/15', ring: '' },
  warn:    { icon: 'text-[#d29922] bg-[#d29922]/15', ring: 'ring-1 ring-[#d29922]/20' },
  danger:  { icon: 'text-[#f85149] bg-[#f85149]/15', ring: 'ring-1 ring-[#f85149]/20' },
};

export function KpiCard({ label, value, sub, icon: Icon, variant = 'default', className, onClick }: KpiCardProps) {
  const s = variantStyles[variant];
  return (
    <div
      onClick={onClick}
      className={cn(
        'flex items-center gap-4 rounded-lg border border-[#30363d]',
        onClick && 'cursor-pointer hover:border-[#58a6ff]/50 transition-colors',
        s.ring, className,
      )}
      style={{ background: 'var(--color-surface)', padding: '17px 20px' }}
    >
      <div className={cn('flex items-center justify-center w-11 h-11 rounded-lg shrink-0', s.icon)}>
        <Icon size={22} strokeWidth={2} />
      </div>
      <div className="min-w-0">
        <p className="text-[15px] text-[#8b949e]" style={{ marginBottom: '10px' }}>{label}</p>
        <p className="text-[24px] font-semibold leading-none text-[#e6edf3]">{value}</p>
        {sub && <p className="text-[15px] text-[#8b949e]" style={{ marginTop: '10px' }}>{sub}</p>}
      </div>
    </div>
  );
}
