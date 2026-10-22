import { useCallback, useEffect, useState } from 'react';
import { Building2, FolderOpen, Plus, X, AlertTriangle, FileX, LogOut } from 'lucide-react';
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';
import { invoke } from '@tauri-apps/api/core';
import { archivos as api, type ArchivoReciente } from '@/api';

interface Props {
  onAbrir: () => void;
}

function formatFecha(iso: string): string {
  const d = new Date(iso);
  const hoy = new Date();
  const ayer = new Date(hoy);
  ayer.setDate(hoy.getDate() - 1);

  const mismaFecha = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (mismaFecha(d, hoy)) {
    return `Hoy a las ${d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}`;
  }
  if (mismaFecha(d, ayer)) return 'Ayer';
  return d.toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function PantallaInicio({ onAbrir }: Props) {
  const [recientes, setRecientes]   = useState<ArchivoReciente[]>([]);
  const [cargando, setCargando]     = useState(true);
  const [abriendo, setAbriendo]     = useState<string | null>(null);
  const [error, setError]           = useState<string | null>(null);

  useEffect(() => {
    api.listar()
      .then(setRecientes)
      .finally(() => setCargando(false));
  }, []);

  const abrirArchivo = useCallback(async (ruta: string) => {
    setError(null);
    setAbriendo(ruta);
    try {
      await api.abrir(ruta);
      onAbrir();
    } catch (e) {
      setError(String(e));
      setAbriendo(null);
    }
  }, [onAbrir]);

  const quitarReciente = useCallback(async (ruta: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await api.quitar(ruta);
    setRecientes(prev => prev.filter(r => r.ruta !== ruta));
  }, []);

  const abrirBrowser = useCallback(async () => {
    const ruta = await openDialog({
      title: 'Abrir base de datos',
      filters: [{ name: 'Base de datos GestProp', extensions: ['db'] }],
    });
    if (typeof ruta === 'string' && ruta) abrirArchivo(ruta);
  }, [abrirArchivo]);

  const nuevoEnBlanco = useCallback(async () => {
    const ruta = await saveDialog({
      title: 'Nuevo archivo en blanco',
      defaultPath: 'gestprop.db',
      filters: [{ name: 'Base de datos GestProp', extensions: ['db'] }],
    });
    if (ruta) abrirArchivo(ruta);
  }, [abrirArchivo]);

  const salir = useCallback(() => { invoke('sair_app'); }, []);

  return (
    <div style={{
      height: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--color-bg)',
      padding: '24px',
    }}>
      <div style={{ width: '100%', maxWidth: 520 }}>

        {/* Cabecera */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 56,
            height: 56,
            borderRadius: 14,
            background: 'var(--color-accent-bg)',
            marginBottom: 14,
          }}>
            <Building2 size={28} style={{ color: 'var(--color-accent)' }} />
          </div>
          <h1 style={{
            fontSize: 26,
            fontWeight: 700,
            color: 'var(--color-text)',
            letterSpacing: '-0.3px',
            margin: 0,
          }}>GestProp</h1>
          <p style={{ fontSize: 13, color: 'var(--color-muted)', marginTop: 4 }}>
            Gestión de patrimonio inmobiliario
          </p>
        </div>

        {/* Panel de archivos recientes */}
        <div style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 10,
          overflow: 'hidden',
          marginBottom: 16,
        }}>
          <div style={{
            padding: '10px 16px',
            borderBottom: '1px solid var(--color-border)',
            fontSize: 11,
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: '0.6px',
            color: 'var(--color-muted)',
          }}>
            Archivos recientes
          </div>

          {cargando ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--color-muted)', fontSize: 13 }}>
              Cargando…
            </div>
          ) : recientes.length === 0 ? (
            <div style={{
              padding: '28px 16px',
              textAlign: 'center',
              color: 'var(--color-muted)',
              fontSize: 13,
            }}>
              <FileX size={32} style={{ marginBottom: 8, opacity: 0.4 }} />
              <div>No hay archivos recientes</div>
            </div>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {recientes.map((item, i) => {
                const activo = abriendo === item.ruta;
                return (
                  <li
                    key={item.ruta}
                    onClick={() => !abriendo && item.existe && abrirArchivo(item.ruta)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '11px 16px',
                      borderTop: i > 0 ? '1px solid var(--color-border)' : undefined,
                      cursor: (!abriendo && item.existe) ? 'pointer' : 'default',
                      opacity: (!item.existe || (abriendo && !activo)) ? 0.45 : 1,
                      transition: 'background 0.1s',
                    }}
                    onMouseEnter={e => {
                      if (!abriendo && item.existe)
                        (e.currentTarget as HTMLLIElement).style.background = 'var(--color-surface2)';
                    }}
                    onMouseLeave={e => {
                      (e.currentTarget as HTMLLIElement).style.background = '';
                    }}
                  >
                    {/* Info */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        marginBottom: 2,
                      }}>
                        <span style={{
                          fontSize: 14,
                          fontWeight: 500,
                          color: 'var(--color-text)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}>
                          {activo ? 'Abriendo…' : item.nombre}
                        </span>
                        {!item.existe && (
                          <AlertTriangle size={13} style={{ color: 'var(--color-warn)', flexShrink: 0 }} />
                        )}
                      </div>
                      <div style={{
                        fontSize: 12,
                        color: 'var(--color-muted)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}>
                        {item.ruta}
                      </div>
                    </div>

                    {/* Fecha */}
                    <span style={{
                      fontSize: 12,
                      color: 'var(--color-muted)',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}>
                      {formatFecha(item.ultima_apertura)}
                    </span>

                    {/* Quitar */}
                    <button
                      onClick={e => quitarReciente(item.ruta, e)}
                      title="Quitar de la lista"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 24,
                        height: 24,
                        borderRadius: 5,
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--color-muted)',
                        cursor: 'pointer',
                        flexShrink: 0,
                        padding: 0,
                      }}
                      onMouseEnter={e => {
                        (e.currentTarget as HTMLButtonElement).style.background = 'var(--color-surface2)';
                        (e.currentTarget as HTMLButtonElement).style.color = 'var(--color-danger)';
                      }}
                      onMouseLeave={e => {
                        (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
                        (e.currentTarget as HTMLButtonElement).style.color = 'var(--color-muted)';
                      }}
                    >
                      <X size={13} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Botones de acción */}
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={abrirBrowser}
            disabled={!!abriendo}
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
              padding: '9px 14px',
              borderRadius: 7,
              border: '1px solid var(--color-border)',
              background: 'var(--color-surface)',
              color: 'var(--color-text)',
              fontSize: 13,
              fontWeight: 500,
              cursor: abriendo ? 'not-allowed' : 'pointer',
              opacity: abriendo ? 0.5 : 1,
            }}
            onMouseEnter={e => {
              if (!abriendo) (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--color-accent)';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--color-border)';
            }}
          >
            <FolderOpen size={15} />
            Abrir archivo…
          </button>

          <button
            onClick={nuevoEnBlanco}
            disabled={!!abriendo}
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
              padding: '9px 14px',
              borderRadius: 7,
              border: '1px solid var(--color-primary-btn)',
              background: 'var(--color-primary-btn)',
              color: '#ffffff',
              fontSize: 13,
              fontWeight: 500,
              cursor: abriendo ? 'not-allowed' : 'pointer',
              opacity: abriendo ? 0.5 : 1,
            }}
            onMouseEnter={e => {
              if (!abriendo) (e.currentTarget as HTMLButtonElement).style.background = 'var(--color-primary-btn-h)';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLButtonElement).style.background = 'var(--color-primary-btn)';
            }}
          >
            <Plus size={15} />
            Nuevo en blanco
          </button>

          <button
            onClick={salir}
            disabled={!!abriendo}
            title="Salir de la aplicación"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
              padding: '9px 14px',
              borderRadius: 7,
              border: '1px solid transparent',
              background: 'transparent',
              color: 'var(--color-muted)',
              fontSize: 13,
              fontWeight: 500,
              cursor: abriendo ? 'not-allowed' : 'pointer',
              opacity: abriendo ? 0.5 : 1,
            }}
            onMouseEnter={e => {
              if (!abriendo) {
                (e.currentTarget as HTMLButtonElement).style.background = 'var(--color-surface2)';
                (e.currentTarget as HTMLButtonElement).style.color = 'var(--color-danger)';
              }
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
              (e.currentTarget as HTMLButtonElement).style.color = 'var(--color-muted)';
            }}
          >
            <LogOut size={15} />
            Salir
          </button>
        </div>

        {/* Error */}
        {error && (
          <div style={{
            marginTop: 12,
            padding: '9px 12px',
            borderRadius: 7,
            background: 'rgba(248,81,73,0.12)',
            border: '1px solid rgba(248,81,73,0.35)',
            fontSize: 12,
            color: 'var(--color-danger)',
          }}>
            {error}
          </div>
        )}

      </div>
    </div>
  );
}
