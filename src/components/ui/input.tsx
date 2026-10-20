import { cn } from '@/lib/utils';
import type { InputHTMLAttributes } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?:   string;
  error?:   string;
  hint?:    string;
}

export function Input({ label, error, hint, className, id, ...props }: InputProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '_');
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-[12px] font-medium text-[#8b949e]">
          {label}
          {props.required && <span className="ml-0.5 text-[#f85149]">*</span>}
        </label>
      )}
      <input
        id={inputId}
        autoComplete="off"
        className={cn(
          'h-9 w-full rounded-md border border-[#484f58] bg-[#0d1117] px-3 text-[14px] text-[#e6edf3]',
          'placeholder:text-[#484f58] outline-none',
          'focus:border-[#58a6ff] focus:ring-1 focus:ring-[#58a6ff]/30',
          'disabled:cursor-not-allowed disabled:opacity-50',
          error && 'border-[#f85149] focus:border-[#f85149] focus:ring-[#f85149]/30',
          className,
        )}
        {...props}
      />
      {error && <p className="text-[12px] text-[#f85149]">{error}</p>}
      {hint && !error && <p className="text-[12px] text-[#484f58]">{hint}</p>}
    </div>
  );
}

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export function Textarea({ label, error, className, id, ...props }: TextareaProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '_');
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-[12px] font-medium text-[#8b949e]">
          {label}
          {props.required && <span className="ml-0.5 text-[#f85149]">*</span>}
        </label>
      )}
      <textarea
        id={inputId}
        autoComplete="off"
        className={cn(
          'w-full resize-none rounded-md border border-[#484f58] bg-[#0d1117] px-3 py-2.5',
          'text-[14px] text-[#e6edf3] placeholder:text-[#484f58] outline-none',
          'focus:border-[#58a6ff] focus:ring-1 focus:ring-[#58a6ff]/30',
          error && 'border-[#f85149]',
          className,
        )}
        rows={props.rows ?? 3}
        {...props}
      />
      {error && <p className="text-[12px] text-[#f85149]">{error}</p>}
    </div>
  );
}
