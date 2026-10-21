import * as RadixDialog from '@radix-ui/react-dialog';
import { Children, isValidElement } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Dialog        = RadixDialog.Root;
export const DialogTrigger = RadixDialog.Trigger;
export const DialogClose   = RadixDialog.Close;

export function DialogContent({
  children,
  className,
  title,
  description,
}: {
  children:    React.ReactNode;
  className?:  string;
  title?:      string;
  description?: string;
}) {
  // Si el contenido es muy largo (muchos campos), el diálogo no debe crecer
  // más allá de la ventana ni empujar el pie (Guardar/Cancelar) fuera de la
  // pantalla: el cuerpo se vuelve desplazable y el pie, si el último hijo es
  // un <DialogFooter>, queda fijo siempre visible.
  const childArray = Children.toArray(children);
  const ultimo = childArray[childArray.length - 1];
  const tienePieFijo = childArray.length > 0 && isValidElement(ultimo) && ultimo.type === DialogFooter;
  const cuerpo = tienePieFijo ? childArray.slice(0, -1) : childArray;
  const pie    = tienePieFijo ? ultimo : null;

  return (
    <RadixDialog.Portal>
      <RadixDialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
      <RadixDialog.Content
        className={cn(
          'fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2',
          'w-full max-w-lg rounded-xl border border-[#484f58] shadow-2xl',
          'bg-[#161b22] p-0 outline-none flex flex-col max-h-[88vh]',
          'data-[state=open]:animate-in data-[state=closed]:animate-out',
          'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
          'data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
          className,
        )}
      >
        {(title || description) && (
          <div className="shrink-0 flex items-start justify-between border-b border-[#30363d]" style={{ padding: '16px' }}>
            <div>
              {title && (
                <RadixDialog.Title className="text-[16px] font-semibold text-[#e6edf3]">
                  {title}
                </RadixDialog.Title>
              )}
              {description && (
                <RadixDialog.Description className="mt-1 text-[15px] text-[#8b949e]">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]">
              <X size={16} />
            </RadixDialog.Close>
          </div>
        )}
        <div className="flex-1 overflow-y-auto min-h-0" style={{ padding: '16px 16px 6px' }}>{cuerpo}</div>
        {pie && <div className="shrink-0" style={{ padding: '0 16px' }}>{pie}</div>}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}

export function DialogFooter({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-center justify-end gap-2 border-t border-[#30363d]', className)} style={{ paddingTop: '10px', paddingBottom: '2px' }}>
      {children}
    </div>
  );
}
