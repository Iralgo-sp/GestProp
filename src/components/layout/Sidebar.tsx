import { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Home, LogOut, ChevronDown, Users, Building2 } from 'lucide-react';

const IS_HOMECORE = import.meta.env.VITE_HOMECORE === '1';
import { NAV_ITEMS } from './nav-items';
import { useTitular } from '@/context/TitularContext';

const GROUP_LABELS: Record<string, string> = {
  principal: 'Principal',
  economico: 'Económico',
  sistema:   'Sistema',
};

/* Colores del lomo del cuaderno: siempre oscuros, igual que FinLock */
const NAV_BG        = '#12180F';
const NAV_FG        = '#9AA592';
const NAV_FG_HOVER  = '#E7EAE0';
const NAV_ACTIVE_BG = 'rgba(156,122,60,.22)';
const NAV_BRASS     = '#9C7A3C';
const NAV_BORDER    = 'rgba(255,255,255,.08)';
const NAV_GROUP_FG  = 'rgba(255,255,255,.30)';

export function Sidebar() {
  const location = useLocation();
  const { titulares, activoId, activo, setActivoId } = useTitular();

  const groups = NAV_ITEMS.reduce<Record<string, typeof NAV_ITEMS>>((acc, item) => {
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
    if (nombre.length <= 18) return '13px';
    if (nombre.length <= 26) return '12px';
    return '11px';
  }

  function handleExit() {
    if (IS_HOMECORE) {
      window.launcher?.goHome();
    } else {
      import('@tauri-apps/api/core').then(({ invoke }) => invoke('sair_app')).catch(() => {});
    }
  }

  return (
    <aside style={{
      width: '175px', minWidth: '175px', flexShrink: 0,
      background: NAV_BG,
      display: 'flex', flexDirection: 'column',
      height: '100%', overflow: 'hidden',
      fontFamily: "system-ui, 'Segoe UI', sans-serif",
    }}>

      {/* Logo */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: '9px',
        padding: '16px 14px 14px',
        borderBottom: `1px solid ${NAV_BORDER}`,
        color: 'white', flexShrink: 0,
        fontFamily: "ui-serif, Georgia, 'Times New Roman', serif",
      }}>
        <div style={{
          width: '28px', height: '28px', flexShrink: 0,
          background: '#303E68', borderRadius: '7px',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Building2 size={14} color="white" />
        </div>
        <span style={{ fontSize: '13.5px', fontWeight: 500, letterSpacing: '-0.1px', color: 'white', whiteSpace: 'nowrap' }}>
          GestProp
        </span>
      </div>

      {/* Titular switcher */}
      <div style={{ padding: '12px 10px 10px', borderBottom: `1px solid ${NAV_BORDER}`, flexShrink: 0 }}>
        <p style={{
          fontSize: '10px', fontWeight: 700, textTransform: 'uppercase',
          letterSpacing: '.07em', color: NAV_GROUP_FG,
          display: 'flex', alignItems: 'center', gap: '5px',
          marginBottom: '7px',
        }}>
          <Users size={11} />
          Titular
        </p>
        <div style={{ position: 'relative' }}>
          <select
            value={activoId ?? ''}
            onChange={e => setActivoId(e.target.value === '' ? null : Number(e.target.value))}
            style={{
              width: '100%', appearance: 'none',
              background: 'rgba(255,255,255,.07)',
              border: `1px solid ${NAV_BORDER}`,
              borderRadius: '5px',
              color: 'white',
              paddingLeft: '8px', paddingRight: '22px',
              paddingTop: '5px', paddingBottom: '5px',
              outline: 'none', cursor: 'pointer',
              fontSize: titularFontSize(activo?.nombre ?? 'Todos'),
              fontWeight: 500,
            }}
          >
            <option value="">Todos los titulares</option>
            {titulares.map(t => (
              <option key={t.id} value={t.id} style={{ background: '#1a2117' }}>{t.nombre}</option>
            ))}
          </select>
          <ChevronDown size={13} style={{
            position: 'absolute', right: '6px', top: '50%',
            transform: 'translateY(-50%)',
            color: NAV_FG, pointerEvents: 'none',
          }} />
        </div>
        {activo && (
          <p style={{ marginTop: '5px', fontSize: '10px', color: NAV_FG, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {activo.codigo} · {activo.tipo_persona === 'juridica' ? 'Empresa' : 'Persona física'}
          </p>
        )}
      </div>

      {/* Nav */}
      <nav style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
        {groupOrder.map((groupKey, gi) => {
          const items = groups[groupKey];
          if (!items) return null;
          return (
            <div key={groupKey}>
              {gi > 0 && (
                <div style={{ height: '1px', background: NAV_BORDER, margin: '8px 14px' }} />
              )}
              <p style={{
                padding: '6px 14px 4px',
                fontSize: '10px', fontWeight: 700,
                textTransform: 'uppercase', letterSpacing: '.06em',
                color: NAV_GROUP_FG,
              }}>
                {GROUP_LABELS[groupKey]}
              </p>
              {items.map((item) => {
                const isActive = location.pathname.startsWith(item.path);
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '10px',
                      width: '100%', padding: '9px 14px',
                      background: isActive ? NAV_ACTIVE_BG : 'none',
                      boxShadow: isActive ? `inset 2px 0 0 ${NAV_BRASS}` : 'none',
                      color: isActive ? 'white' : NAV_FG,
                      fontSize: '13px', fontWeight: isActive ? 500 : 400,
                      textDecoration: 'none', cursor: 'pointer',
                      transition: 'background .12s, color .12s',
                    }}
                    onMouseEnter={e => {
                      if (!isActive) {
                        (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,.06)';
                        (e.currentTarget as HTMLElement).style.color = NAV_FG_HOVER;
                      }
                    }}
                    onMouseLeave={e => {
                      if (!isActive) {
                        (e.currentTarget as HTMLElement).style.background = 'none';
                        (e.currentTarget as HTMLElement).style.color = NAV_FG;
                      }
                    }}
                  >
                    <Icon size={15} strokeWidth={isActive ? 2.2 : 1.8} style={{ flexShrink: 0, opacity: isActive ? 1 : 0.8 }} />
                    {item.label}
                  </NavLink>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Footer */}
      <div style={{ flexShrink: 0, borderTop: `1px solid ${NAV_BORDER}` }}>
        <button
          onClick={handleExit}
          style={{
            display: 'flex', alignItems: 'center', gap: '10px',
            width: '100%', padding: '9px 14px',
            background: 'none', border: 'none', cursor: 'pointer',
            color: NAV_FG, fontSize: '13px', fontWeight: 400,
            transition: 'background .12s, color .12s',
          }}
          onMouseEnter={e => {
            (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,.06)';
            (e.currentTarget as HTMLElement).style.color = IS_HOMECORE ? '#c8a05a' : '#f85149';
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLElement).style.background = 'none';
            (e.currentTarget as HTMLElement).style.color = NAV_FG;
          }}
        >
          {IS_HOMECORE
            ? <Home size={14} strokeWidth={1.8} style={{ flexShrink: 0 }} />
            : <LogOut size={14} strokeWidth={1.8} style={{ flexShrink: 0 }} />
          }
          {IS_HOMECORE ? 'Inicio HomeCore' : 'Salir de GestProp'}
        </button>
        <div style={{ padding: '0 14px 8px' }}>
          <p style={{ fontSize: '10px', color: 'rgba(255,255,255,.20)' }}>v0.1.0</p>
        </div>
      </div>
    </aside>
  );
}
