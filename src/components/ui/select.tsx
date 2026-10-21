import { cn } from '@/lib/utils';
import { ChevronDown } from 'lucide-react';
import type { SelectHTMLAttributes } from 'react';

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?:    string;
  error?:    string;
  children:  React.ReactNode;
}

export function Select({ label, error, className, id, children, style, ...props }: SelectProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '_');
  return (
    <div className="flex flex-col gap-2">
      {label && (
        <label htmlFor={inputId} className="text-[14px] font-medium text-[#8b949e]">
          {label}
          {props.required && <span className="ml-0.5 text-[#f85149]">*</span>}
        </label>
      )}
      <div className="relative">
        <select
          id={inputId}
          className={cn(
            'h-9 w-full appearance-none rounded-md border border-[#484f58]',
            'bg-[#0d1117] pr-9 text-[16px] text-[#e6edf3] outline-none',
            'focus:border-[#58a6ff] focus:ring-1 focus:ring-[#58a6ff]/30',
            'disabled:cursor-not-allowed disabled:opacity-50',
            error && 'border-[#f85149]',
            className,
          )}
          style={{ paddingLeft: '12px', ...style }}
          {...props}
        >
          {children}
        </select>
        <ChevronDown size={16} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8b949e]" />
      </div>
      {error && <p className="text-[14px] text-[#f85149]">{error}</p>}
    </div>
  );
}

export function SelectOption({ value, children }: { value: string; children: React.ReactNode }) {
  return <option value={value}>{children}</option>;
}
