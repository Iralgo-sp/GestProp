import { useEffect, useState } from 'react';
import { AlertTriangle, Info, XCircle } from 'lucide-react';
import { Button } from './button';
import { Dialog, DialogContent, DialogFooter } from './dialog';

type Kind = 'warning' | 'info' | 'error';

interface ConfirmOpts {
  title?:       string;
  kind?:        Kind;
  okLabel?:     string;
  cancelLabel?: string;
}

interface MessageOpts {
  title?:   string;
  kind?:    Kind;
  okLabel?: string;
}

interface PendingConfirm {
  id:      number;
  mode:    'confirm';
  text:    string;
  opts:    ConfirmOpts;
  resolve: (v: boolean) => void;
}

interface PendingMessage {
  id:      number;
  mode:    'message';
  text:    string;
  opts:    MessageOpts;
  resolve: () => void;
}

type Pending = PendingConfirm | PendingMessage;

let counter = 0;
let push: ((p: Pending) => void) | null = null;

/** Diálogo de confirmación con la estética de la app (sustituye al nativo de Tauri). */
export function confirm(text: string, opts: ConfirmOpts = {}): Promise<boolean> {
  return new Promise(resolve => {
    push?.({ id: ++counter, mode: 'confirm', text, opts, resolve });
  });
}

/** Diálogo de aviso con la estética de la app (sustituye al nativo de Tauri). */
export function message(text: string, opts: MessageOpts = {}): Promise<void> {
  return new Promise(resolve => {
    push?.({ id: ++counter, mode: 'message', text, opts, resolve });
  });
}

const KIND_ICON: Record<Kind, typeof AlertTriangle> = {
  warning: AlertTriangle,
  info:    Info,
  error:   XCircle,
};
/* Colores semánticos del confirm dialog — independientes del tema */
const KIND_COLOR: Record<Kind, string> = {
  warning: 'var(--color-warn)',
  info:    'var(--color-accent)',
  error:   'var(--color-danger)',
};

/**
 * Montar una única vez cerca de la raíz de la app.
 * Usa el mismo primitivo Radix (Dialog) que el resto de diálogos de la app
 * en vez de un <div> fijo propio: así se registra correctamente en la pila
 * de capas de Radix y sigue siendo pulsable aunque se abra por encima de
 * otro Dialog ya abierto (p. ej. confirmar algo desde dentro del detalle de
 * una factura) — con un <div> suelto, el Dialog de debajo bloquea sus
 * propios clics "fuera" y los botones del aviso quedan inertes.
 */
export function ConfirmDialogHost() {
  const [queue, setQueue] = useState<Pending[]>([]);

  useEffect(() => {
    push = (item) => setQueue(q => [...q, item]);
    return () => { push = null; };
  }, []);

  const current = queue[0];
  if (!current) return null;

  const kind  = current.opts.kind ?? 'info';
  const Icon  = KIND_ICON[kind];
  const color = KIND_COLOR[kind];

  function settle(value: boolean) {
    if (current.mode === 'confirm') current.resolve(value);
    else current.resolve();
    setQueue(q => q.slice(1));
  }

  return (
    <Dialog open onOpenChange={v => { if (!v) settle(false); }}>
      <DialogContent className="max-w-md">
        <div className="flex items-start gap-3">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
            style={{ background: `${color}1a` }}
          >
            <Icon size={18} style={{ color }} />
          </div>
          <div className="flex-1 pt-0.5 min-w-0">
            {current.opts.title && (
              <p style={{ fontSize: '15px', fontWeight: 600, color: 'var(--color-text)' }}>{current.opts.title}</p>
            )}
            <p style={{ marginTop: '4px', fontSize: '13px', lineHeight: '1.6', color: 'var(--color-muted)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{current.text}</p>
          </div>
        </div>
        <DialogFooter>
          {current.mode === 'confirm' && (
            <Button size="sm" variant="secondary" onClick={() => settle(false)}>
              {current.opts.cancelLabel ?? 'Cancelar'}
            </Button>
          )}
          <Button
            size="sm"
            variant={kind === 'error' || (kind === 'warning' && current.mode === 'confirm') ? 'danger' : 'primary'}
            onClick={() => settle(true)}
          >
            {current.opts.okLabel ?? (current.mode === 'confirm' ? 'Aceptar' : 'Entendido')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
