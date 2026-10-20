import { useEffect, useState } from 'react';
import { AlertTriangle, Info, XCircle } from 'lucide-react';
import { Button } from './button';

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
const KIND_COLOR: Record<Kind, string> = {
  warning: '#d29922',
  info:    '#58a6ff',
  error:   '#f85149',
};

/** Montar una única vez cerca de la raíz de la app. */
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
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-[2px]"
      style={{ fontFamily: "'Aptos', 'Calibri', 'Segoe UI', sans-serif" }}
      onMouseDown={e => { if (e.target === e.currentTarget && current.mode === 'confirm') settle(false); }}
    >
      <div
        className="w-full max-w-sm rounded-xl border border-[#484f58] bg-[#161b22] shadow-2xl"
        style={{ padding: '20px' }}
      >
        <div className="flex items-start gap-3">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
            style={{ background: `${color}1a` }}
          >
            <Icon size={18} style={{ color }} />
          </div>
          <div className="flex-1 pt-0.5">
            {current.opts.title && (
              <p className="text-[14px] font-semibold text-[#e6edf3]">{current.opts.title}</p>
            )}
            <p className="mt-1 text-[13px] leading-relaxed text-[#8b949e]">{current.text}</p>
          </div>
        </div>
        <div className="mt-5 flex items-center justify-end gap-2">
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
        </div>
      </div>
    </div>
  );
}
