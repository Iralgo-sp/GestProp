import * as RadixDialog from '@radix-ui/react-dialog';
import { Children, isValidElement } from 'react';
import { X } from 'lucide-react';

export const Dialog        = RadixDialog.Root;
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
  const childArray = Children.toArray(children);
  const ultimo = childArray[childArray.length - 1];
  const tienePieFijo = childArray.length > 0 && isValidElement(ultimo) && ultimo.type === DialogFooter;
  const cuerpo = tienePieFijo ? childArray.slice(0, -1) : childArray;
  const pie    = tienePieFijo ? ultimo : null;

  return (
    <RadixDialog.Portal>
      <RadixDialog.Overlay style={{
        position: 'fixed', inset: 0, zIndex: 40,
        background: 'rgba(15,23,42,.45)',
        animation: 'fadeIn .15s ease',
      }} />
      <RadixDialog.Content
        className={className}
        style={{
          position: 'fixed', left: '50%', top: '50%', zIndex: 50,
          transform: 'translate(-50%, -50%)',
          width: '100%', maxWidth: '520px',
          maxHeight: '90vh',
          display: 'flex', flexDirection: 'column',
          background: 'linear-gradient(180deg, color-mix(in srgb, var(--color-surface) 96%, white 4%), var(--color-surface))',
          border: '1px solid var(--color-border)',
          borderRadius: '10px',
          boxShadow: '0 1px 0 rgba(255,255,255,.5) inset, 0 8px 32px rgba(0,0,0,.18)',
          outline: 'none',
          overflow: 'hidden',
          animation: 'zoomIn .15s ease',
        }}
      >
        {(title || description) && (
          <div style={{
            flexShrink: 0, display: 'flex', alignItems: 'flex-start',
            justifyContent: 'space-between',
            padding: '16px 20px',
            borderBottom: '1px solid var(--color-border)',
          }}>
            <div>
              {title && (
                <RadixDialog.Title style={{
                  fontSize: '15px', fontWeight: 600,
                  color: 'var(--color-text)',
                }}>
                  {title}
                </RadixDialog.Title>
              )}
              {description && (
                <RadixDialog.Description style={{
                  marginTop: '3px', fontSize: '13px',
                  color: 'var(--color-muted)',
                }}>
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: '28px', height: '28px',
              background: 'none', border: 'none', cursor: 'pointer',
              borderRadius: '4px', color: 'var(--color-muted)',
              flexShrink: 0,
              transition: 'background .12s, color .12s',
            }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLElement).style.background = 'var(--color-bg)';
                (e.currentTarget as HTMLElement).style.color = 'var(--color-text)';
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLElement).style.background = 'none';
                (e.currentTarget as HTMLElement).style.color = 'var(--color-muted)';
              }}
            >
              <X size={15} />
            </RadixDialog.Close>
          </div>
        )}

        <div style={{ flex: 1, overflowY: 'auto', minHeight: 0, padding: '20px 20px 10px' }}>
          {cuerpo}
        </div>

        {pie && (
          <div style={{ flexShrink: 0, padding: '0 20px 16px' }}>
            {pie}
          </div>
        )}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}

export function DialogFooter({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={className}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px',
        borderTop: '1px solid var(--color-border)',
        paddingTop: '14px',
      }}
    >
      {children}
    </div>
  );
}
