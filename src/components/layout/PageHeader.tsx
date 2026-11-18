import { ExternalLink } from 'lucide-react';
import { cn } from '@/lib/utils';
import { abrirEnVentana } from '@/lib/popout';

interface PageHeaderProps {
  title:      string;
  subtitle?:  string;
  actions?:   React.ReactNode;
  className?: string;
  /** Ruta de la sección (p.ej. '/pagos'). Si se indica, se muestra el botón para abrir esta sección en una ventana separada. */
  popoutRuta?: string;
}

export function PageHeader({ title, subtitle, actions, className, popoutRuta }: PageHeaderProps) {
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
      <div className="flex items-center gap-2">
        {actions}
        {popoutRuta && (
          <button
            onClick={() => abrirEnVentana(`${popoutRuta.replace(/^\//, '').replace(/\//g, '-')}-popout`, popoutRuta, title)}
            title="Abrir en ventana separada"
            className="flex items-center justify-center w-7 h-7 rounded text-[#8b949e] hover:text-[#e6edf3] hover:bg-[#30363d] transition-colors"
          >
            <ExternalLink size={15} />
          </button>
        )}
      </div>
    </div>
  );
}
