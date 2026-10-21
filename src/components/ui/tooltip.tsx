import * as T from '@radix-ui/react-tooltip';
import { cn } from '@/lib/utils';

export const TooltipProvider = T.Provider;

interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
  delayDuration?: number;
}

export function Tooltip({ content, children, side = 'right', delayDuration = 400 }: TooltipProps) {
  return (
    <T.Root delayDuration={delayDuration}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={6}
          className={cn(
            'z-50 rounded px-2 py-1.5 text-sm font-medium',
            'bg-[#21262d] text-[#e6edf3] border border-[#30363d]',
            'shadow-lg animate-in fade-in-0 zoom-in-95',
          )}
        >
          {content}
          <T.Arrow className="fill-[#21262d]" />
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
