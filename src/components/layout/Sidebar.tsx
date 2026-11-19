import { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Home, LogOut, ChevronDown, Users } from 'lucide-react';

const IS_HOMECORE = import.meta.env.VITE_HOMECORE === '1';
import { cn } from '@/lib/utils';
import { Separator } from '@/components/ui/separator';
import { TooltipProvider } from '@/components/ui/tooltip';
import { NAV_ITEMS } from './nav-items';
import { Building2 } from 'lucide-react';
import { useTitular } from '@/context/TitularContext';

const GROUP_LABELS: Record<string, string> = {
  principal: 'Principal',
  economico: 'Económico',
  sistema:   'Sistema',
};

export function Sidebar() {
  const location = useLocation();
  const { titulares, activoId, activo, setActivoId } = useTitular();

  const items = NAV_ITEMS;

  const groups = items.reduce<Record<string, typeof NAV_ITEMS>>((acc, item) => {
    const g = item.group ?? 'principal';
    if (!acc[g]) acc[g] = [];
    acc[g].push(item);
    return acc;
  }, {});

  const groupOrder = ['principal', 'economico', 'sistema'];

  useEffect(() => {
    if (!IS_HOMECORE) {
      import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
        const title = activo ? `GestProp · ${activo.nombre}` : 'GestProp';
        getCurrentWindow().setTitle(title).catch(() => {});
      }).catch(() => {});
    }
  }, [activo]);

  function titularFontSize(nombre: string): string {
    if (nombre.length <= 18) return '17px';
    if (nombre.length <= 26) return '15px';
    if (nombre.length <= 34) return '13px';
    return '12px';
  }

  function handleExit() {
    if (IS_HOMECORE) {
      window.launcher?.goHome();
    } else {
      import('@tauri-apps/api/core').then(({ invoke }) => invoke('sair_app')).catch(() => {});
    }
  }

  return (
    <TooltipProvider>
      <aside
        className="flex flex-col h-full w-[220px] shrink-0 border-r border-[#30363d]"
        style={{ background: 'var(--color-sidebar)', fontFamily: "'Aptos', 'Calibri', 'Segoe UI', sans-serif" }}
      >
        {/* Logo */}
        <div className="flex items-center gap-3 px-4 h-14 border-b border-[#30363d] shrink-0">
          <div className="flex items-center justify-center w-9 h-9 rounded-md bg-[#1f6feb]">
            <Building2 size={17} className="text-white" />
          </div>
          <span className="font-semibold text-[16px] tracking-tight text-[#e6edf3]">GestProp</span>
        </div>

        {/* Titular switcher */}
        <div className="shrink-0 px-3" style={{ paddingTop: '16px', paddingBottom: '20px' }}>
          <div
            className="rounded-lg p-3"
            style={{ background: 'rgba(88, 166, 255, 0.10)', border: '1px solid rgba(88, 166, 255, 0.35)' }}
          >
            <p className="text-[16px] font-bold uppercase tracking-widest text-[#58a6ff] mb-2.5 flex items-center justify-center gap-2">
              <Users size={17} />
              Titular activo
            </p>
            <div className="relative">
              <select
                value={activoId ?? ''}
                onChange={e => setActivoId(e.target.value === '' ? null : Number(e.target.value))}
                className="w-full appearance-none rounded-md border border-[#30363d] bg-[#0d1117] pr-8 py-3 font-bold text-[#e6edf3] outline-none focus:border-[#58a6ff] transition-colors cursor-pointer"
                style={{ paddingLeft: '12px', fontSize: titularFontSize(activo?.nombre ?? 'Todos los titulares') }}
              >
                <option value="">Todos los titulares</option>
                {titulares.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.nombre}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8b949e]" />
            </div>
            {activo && (
              <p className="mt-2 text-[15px] font-semibold text-[#8b949e] text-center truncate">
                {activo.codigo} · {activo.tipo_persona === 'juridica' ? 'Empresa' : 'Persona física'}
              </p>
            )}
          </div>
        </div>

        <div className="px-3">
          <Separator className="shrink-0" />
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-2" style={{ paddingTop: '20px', paddingBottom: '16px' }}>
          {groupOrder.map((groupKey, gi) => {
            const items = groups[groupKey];
            if (!items) return null;
            return (
              <div key={groupKey} style={gi > 0 ? { marginTop: '24px' } : undefined}>
                {gi > 0 && <Separator className="mb-1" />}
                <p className="px-2 mb-2.5 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">
                  {GROUP_LABELS[groupKey]}
                </p>
                {items.map((item) => {
                  const isActive = location.pathname.startsWith(item.path);
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      className={cn(
                        'flex items-center gap-3 px-2 py-3 rounded text-[16px] font-medium mb-1',
                        'transition-colors duration-100',
                        isActive
                          ? 'bg-[#1f6feb]/15 text-[#58a6ff]'
                          : 'text-[#8b949e] hover:text-[#e6edf3] hover:bg-[#21262d]',
                      )}
                    >
                      <Icon
                        size={18}
                        strokeWidth={isActive ? 2.2 : 1.8}
                        className="shrink-0"
                      />
                      {item.label}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Footer */}
        <div className="shrink-0 border-t border-[#30363d]">
          {IS_HOMECORE ? (
            <button
              onClick={handleExit}
              className="flex items-center gap-3 w-full px-4 py-3 text-[16px] font-medium text-[#8b949e] hover:text-[#58a6ff] hover:bg-[#58a6ff]/10 transition-colors"
            >
              <Home size={17} strokeWidth={1.8} />
              Inicio HomeCore
            </button>
          ) : (
            <button
              onClick={handleExit}
              className="flex items-center gap-3 w-full px-4 py-3 text-[16px] font-medium text-[#8b949e] hover:text-[#f85149] hover:bg-[#f85149]/10 transition-colors"
            >
              <LogOut size={17} strokeWidth={1.8} />
              Salir de GestProp
            </button>
          )}
          <div className="px-4 pb-3 pt-0.5">
            <p className="text-[13px] text-[#484f58]">v0.1.0</p>
          </div>
        </div>
      </aside>
    </TooltipProvider>
  );
}
