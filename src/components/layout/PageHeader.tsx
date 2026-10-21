import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title:    string;
  subtitle?: string;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, subtitle, actions, className }: PageHeaderProps) {
  return (
    <div className={cn(
      'flex items-center justify-between h-14 shrink-0',
      'border-b border-[#30363d]',
      className,
    )} style={{ paddingLeft: '32px', paddingRight: '27px' }}>
      <div className="flex items-baseline gap-3">
        <h1 className="text-[18px] font-semibold text-[#e6edf3]">{title}</h1>
        {subtitle && (
          <span className="text-[16px] text-[#8b949e]">{subtitle}</span>
        )}
      </div>
      {actions && (
        <div className="flex items-center gap-2">{actions}</div>
      )}
    </div>
  );
}
