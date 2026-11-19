const BAR_BG     = '#12180F';
const BAR_BORDER = '#2a3524';
const FG         = '#8f9b87';
const FL_COLOR   = '#5b74bf';
const GP_COLOR   = '#3a7d44';
const MW_COLOR   = '#8b6a9e';

declare global {
  interface Window {
    launcher?: {
      goHome:  () => void;
      openApp: (name: string) => void;
    };
  }
}

export function HcStatusbar() {
  if (!window.launcher) return null;

  return (
    <div style={{
      position: 'fixed', bottom: 0, left: 0, right: 0,
      height: '36px', background: BAR_BG,
      borderTop: `1px solid ${BAR_BORDER}`,
      display: 'flex', alignItems: 'center',
      padding: '0 12px', zIndex: 10000,
      fontFamily: "ui-monospace, 'Cascadia Code', Consolas, monospace",
      fontSize: '12px',
    }}>

      {/* Botón volver al lanzador */}
      <button
        onClick={() => window.launcher!.goHome()}
        style={{
          display: 'flex', alignItems: 'center', gap: '7px',
          color: FG, background: 'none', border: 'none',
          borderRight: `1px solid ${BAR_BORDER}`,
          padding: '0 12px 0 0', marginRight: '12px',
          height: '100%', cursor: 'pointer',
          fontFamily: 'inherit', fontSize: '12px',
        }}
        onMouseEnter={e => { e.currentTarget.style.color = '#c8a05a'; }}
        onMouseLeave={e => { e.currentTarget.style.color = FG; }}
      >
        <span style={{
          width: '16px', height: '16px', borderRadius: '4px',
          background: '#2a1f0d', display: 'flex', alignItems: 'center',
          justifyContent: 'center', fontSize: '9px', fontWeight: 700,
          color: '#c8a05a', flexShrink: 0,
        }}>HC</span>
        HomeCore
      </button>

      {/* App activa: GestProp */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: '7px',
        color: '#5c6b55', fontSize: '11px', flex: 1,
      }}>
        <span style={{
          width: '7px', height: '7px', borderRadius: '50%',
          background: GP_COLOR, flexShrink: 0,
        }} />
        GestProp
      </div>

      {/* Otras apps */}
      <div style={{ display: 'flex', gap: '5px' }}>
        <button
          onClick={() => window.launcher!.openApp('finlock')}
          style={{
            display: 'flex', alignItems: 'center', gap: '5px',
            padding: '3px 9px', borderRadius: '4px',
            border: `1px solid ${BAR_BORDER}`, background: 'none',
            fontFamily: 'inherit', fontSize: '11px',
            cursor: 'pointer', color: '#5c6b55',
          }}
          onMouseEnter={e => { e.currentTarget.style.borderColor = FL_COLOR; e.currentTarget.style.color = FL_COLOR; }}
          onMouseLeave={e => { e.currentTarget.style.borderColor = BAR_BORDER; e.currentTarget.style.color = '#5c6b55'; }}
        >
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: FL_COLOR, flexShrink: 0 }} />
          FinLock
        </button>

        <div style={{
          display: 'flex', alignItems: 'center', gap: '5px',
          padding: '3px 9px', borderRadius: '4px',
          border: `1px solid ${BAR_BORDER}`,
          fontFamily: 'inherit', fontSize: '11px',
          color: '#5c6b55', opacity: .4,
        }}>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: MW_COLOR, flexShrink: 0 }} />
          MWS
        </div>
      </div>
    </div>
  );
}
