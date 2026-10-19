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

const sevStyles: Record<Severity, { dot: string; text: string; hover: string }> = {
  info:   { dot: 'bg-[#58a6ff]', text: 'text-[#58a6ff]',  hover: 'hover:bg-[#1f6feb]/10' },
  warn:   { dot: 'bg-[#d29922]', text: 'text-[#d29922]',  hover: 'hover:bg-[#d29922]/10' },
  danger: { dot: 'bg-[#f85149]', text: 'text-[#f85149]',  hover: 'hover:bg-[#f85149]/10' },
};

export function AlertRow({ icon: Icon, text, count, severity = 'info', onClick }: AlertRowProps) {
  if (count === 0) return null;
  const s = sevStyles[severity];
  return (
    <button
      onClick={onClick}
      className={cn(
        'w-full flex items-center gap-3 px-4 py-3 rounded text-left',
        'transition-colors cursor-pointer',
        s.hover,
      )}
    >
      <span className={cn('w-2 h-2 rounded-full shrink-0', s.dot)} />
      <Icon size={15} className={cn('shrink-0', s.text)} strokeWidth={2} />
      <span className="flex-1 text-[14px] text-[#c9d1d9]">{text}</span>
      <span className={cn('text-[13px] font-semibold tabular-nums', s.text)}>{count}</span>
    </button>
  );
}
