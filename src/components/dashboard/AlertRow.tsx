import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';

type Severity = 'info' | 'warn' | 'danger';

interface AlertRowProps {
  icon:       LucideIcon;
  text:       string;
  count:      number;
  severity?:  Severity;
  onClick?:   () => void;
}

const sevStyles: Record<Severity, { badgeBg: string; text: string; hoverBorder: string }> = {
  info:   { badgeBg: 'bg-[#58a6ff]/15', text: 'text-[#58a6ff]',  hoverBorder: 'hover:border-[#1f6feb]/50' },
  warn:   { badgeBg: 'bg-[#d29922]/15', text: 'text-[#d29922]',  hoverBorder: 'hover:border-[#d29922]/50' },
  danger: { badgeBg: 'bg-[#f85149]/15', text: 'text-[#f85149]',  hoverBorder: 'hover:border-[#f85149]/50' },
};

/** Tarjeta de alerta — pensada para ir en una cuadrícula de 2 columnas, no a ancho completo. */
export function AlertRow({ icon: Icon, text, count, severity = 'info', onClick }: AlertRowProps) {
  if (count === 0) return null;
  const s = sevStyles[severity];
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-3 rounded-lg border border-[#30363d] text-left',
        'transition-colors cursor-pointer',
        s.hoverBorder,
      )}
      style={{ background: 'var(--color-surface)', padding: '14px 16px' }}
    >
      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', s.badgeBg)}>
        <Icon size={17} className={s.text} strokeWidth={2} />
      </span>
      <span className="flex-1 text-[16px] text-[#c9d1d9]">{text}</span>
      <span className={cn('text-[19px] font-semibold tabular-nums', s.text)}>{count}</span>
    </button>
  );
}
