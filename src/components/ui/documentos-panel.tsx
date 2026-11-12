import { useState, useEffect, useCallback } from 'react';
import {
  Paperclip, Upload, Trash2, ExternalLink,
  FileText, Receipt, Shield, Award, CreditCard, FileSpreadsheet, FileCheck, File,
  FolderOpen, X, ChevronLeft,
} from 'lucide-react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { confirm } from '@/components/ui/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { documentos, type DocItem } from '../../api';

interface Props {
  entidadTipo: 'inmueble' | 'contrato' | 'arrendatario' | 'titular' | 'proveedor' | 'incidencia';
  entidadId: number;
  /** 'sm' (por defecto) = píldora en línea; 'lg' = icono grande con etiqueta debajo, para paneles laterales. */
  size?: 'sm' | 'lg';
}

const TIPOS_DOC: { value: string; label: string; icon: React.ElementType; color: string }[] = [
  { value: 'escritura',   label: 'Escritura',          icon: FileCheck,      color: '#3fb950' },
  { value: 'contrato',    label: 'Contrato',            icon: FileText,       color: '#58a6ff' },
  { value: 'dni',         label: 'DNI / Pasaporte',     icon: CreditCard,     color: '#bc8cff' },
  { value: 'recibo',      label: 'Recibo',              icon: Receipt,        color: '#e3b341' },
  { value: 'factura',     label: 'Factura',             icon: Receipt,        color: '#e3b341' },
  { value: 'presupuesto', label: 'Presupuesto',         icon: FileSpreadsheet,color: '#f0883e' },
  { value: 'seguro',      label: 'Seguro',              icon: Shield,         color: '#39d353' },
  { value: 'licencia',    label: 'Licencia / Permiso',  icon: Award,          color: '#79c0ff' },
  { value: 'certificado', label: 'Certificado',         icon: Award,          color: '#a371f7' },
  { value: 'otro',        label: 'Otro',                icon: File,           color: '#8b949e' },
];

function tipoInfo(value: string) {
  return TIPOS_DOC.find(t => t.value === value) ?? TIPOS_DOC[TIPOS_DOC.length - 1];
}

function formatFecha(iso: string) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

// Convierte un color hex a rgba con la opacidad indicada
function hexAlpha(hex: string, alpha: number) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function DocumentosBtn({ entidadTipo, entidadId, size = 'sm' }: Props) {
  const [open, setOpen]             = useState(false);
  const [docs, setDocs]             = useState<DocItem[]>([]);
  const [loading, setLoading]       = useState(false);
  const [vista, setVista]           = useState<'lista' | 'form'>('lista');

  const [rutaOrigen, setRutaOrigen] = useState('');
  const [tipo, setTipo]             = useState('otro');
  const [nombre, setNombre]         = useState('');
  const [fechaDoc, setFechaDoc]     = useState('');
  const [notas, setNotas]           = useState('');
  const [guardando, setGuardando]   = useState(false);
  const [error, setError]           = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    try {
      setDocs(await documentos.listar_entidad(entidadTipo, entidadId));
    } catch (e: any) {
      setError(e?.mensaje ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [open, entidadTipo, entidadId]);

  useEffect(() => { cargar(); }, [cargar]);

  // Carga silenciosa al montar para mostrar el conteo en el botón sin abrir el panel
  useEffect(() => {
    documentos.listar_entidad(entidadTipo, entidadId).then(setDocs).catch(() => {});
  }, [entidadTipo, entidadId]);

  function abrirPanel() { setOpen(true); setVista('lista'); setError(null); }

  function cerrar() {
    setOpen(false);
    setVista('lista');
    setRutaOrigen(''); setNombre(''); setTipo('otro'); setFechaDoc(''); setNotas('');
    setError(null);
  }

  function irAForm() {
    setRutaOrigen(''); setNombre(''); setTipo('otro'); setFechaDoc(''); setNotas('');
    setError(null);
    setVista('form');
  }

  async function elegirArchivo() {
    const selected = await openDialog({ multiple: false, title: 'Seleccionar documento' });
    if (!selected) return;
    const ruta = selected as string;
    setRutaOrigen(ruta);
    if (!nombre) {
      const base = ruta.split(/[\\/]/).pop() ?? '';
      setNombre(base.replace(/\.[^/.]+$/, ''));
    }
  }

  async function adjuntar() {
    if (!rutaOrigen || !nombre) return;
    setGuardando(true);
    setError(null);
    try {
      const doc = await documentos.adjuntar(
        entidadTipo, entidadId, rutaOrigen, tipo,
        nombre, fechaDoc || null, notas || null,
      );
      setDocs(prev => [doc, ...prev]);
      setVista('lista');
    } catch (e: any) {
      setError(e?.mensaje ?? String(e));
    } finally {
      setGuardando(false);
    }
  }

  async function eliminar(id: number, nombreDoc: string) {
    const ok = await confirm(`¿Eliminar "${nombreDoc}"?`, { title: 'Eliminar documento', kind: 'warning' });
    if (!ok) return;
    try {
      await documentos.eliminar(id);
      setDocs(prev => prev.filter(d => d.documento_id !== id));
    } catch (e: any) {
      setError(e?.mensaje ?? String(e));
    }
  }

  async function abrir(id: number) {
    try { await documentos.abrir(id); }
    catch (e: any) { setError(e?.mensaje ?? String(e)); }
  }

  const count = docs.length;

  return (
    <>
      {/* ── Botón disparador ───────────────────────────────── */}
      {size === 'lg' ? (
        <button
          onClick={abrirPanel}
          className="flex flex-col items-center gap-1.5 rounded-md px-3 py-2.5 text-[12.5px] font-medium transition-colors hover:opacity-80"
          style={{
            color: count > 0 ? 'var(--color-accent)' : 'var(--color-muted)',
          }}
          title="Documentos adjuntos"
        >
          <Paperclip size={24} />
          <span>Documentos{count > 0 ? ` (${count})` : ''}</span>
        </button>
      ) : (
        <button
          onClick={abrirPanel}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[13px] font-medium transition-colors"
          style={{
            background: count > 0 ? 'var(--color-accent-bg)' : 'transparent',
            color: count > 0 ? 'var(--color-accent)' : 'var(--color-muted)',
            border: `1px solid ${count > 0 ? 'var(--color-accent)' : 'var(--color-border)'}`,
          }}
          title="Documentos adjuntos"
        >
          <Paperclip size={14} />
          <span>{count > 0 ? count : 'Docs'}</span>
        </button>
      )}

      {/* ── Panel modal ────────────────────────────────────── */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ background: 'rgba(0,0,0,0.65)' }}
          onClick={e => { if (e.target === e.currentTarget) cerrar(); }}
        >
          <div
            className="flex flex-col w-full"
            style={{
              maxWidth: 540,
              maxHeight: '85vh',
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 12,
              boxShadow: '0 24px 64px rgba(0,0,0,0.45)',
            }}
          >
            {/* ── Cabecera ── */}
            <div
              className="flex items-center justify-between"
              style={{ borderBottom: '1px solid var(--color-border)', flexShrink: 0, padding: '14px 24px' }}
            >
              {vista === 'form' ? (
                <button
                  onClick={() => setVista('lista')}
                  className="flex items-center gap-1.5 text-[14px] font-medium"
                  style={{ color: 'var(--color-muted)' }}
                >
                  <ChevronLeft size={16} /> Volver
                </button>
              ) : (
                <div className="flex items-center gap-3">
                  <span className="text-[16px] font-semibold" style={{ color: 'var(--color-text)' }}>
                    Documentos adjuntos
                  </span>
                  {count > 0 && (
                    <span
                      className="text-[12px] font-semibold px-2 py-0.5 rounded-full tabular-nums"
                      style={{ background: 'var(--color-accent-bg)', color: 'var(--color-accent)' }}
                    >
                      {count}
                    </span>
                  )}
                </div>
              )}
              <button
                onClick={cerrar}
                className="flex items-center justify-center w-8 h-8 rounded-md transition-colors hover:bg-[var(--color-surface2)]"
                style={{ color: 'var(--color-muted)' }}
              >
                <X size={16} />
              </button>
            </div>

            {/* ── Vista: lista ── */}
            {vista === 'lista' && (
              <>
                <div className="flex-1 overflow-y-auto" style={{ minHeight: 0, padding: '20px 24px' }}>
                  {loading && (
                    <p className="text-[14px] text-center py-6" style={{ color: 'var(--color-muted)' }}>
                      Cargando…
                    </p>
                  )}
                  {!loading && docs.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-10 gap-3">
                      <div
                        className="flex items-center justify-center w-14 h-14 rounded-2xl"
                        style={{ background: 'var(--color-surface2)' }}
                      >
                        <Paperclip size={26} style={{ color: 'var(--color-border)' }} />
                      </div>
                      <p className="text-[14px]" style={{ color: 'var(--color-muted)' }}>
                        No hay documentos adjuntos
                      </p>
                    </div>
                  )}
                  <div className="flex flex-col gap-2">
                    {docs.map(doc => {
                      const info = tipoInfo(doc.tipo);
                      const Icon = info.icon;
                      return (
                        <div
                          key={doc.documento_id}
                          className="flex items-center gap-4 px-4 py-3.5 rounded-lg"
                          style={{
                            background: 'var(--color-bg)',
                            border: '1px solid var(--color-border)',
                          }}
                        >
                          {/* Icono de tipo */}
                          <div
                            className="flex items-center justify-center w-10 h-10 rounded-xl flex-shrink-0"
                            style={{ background: hexAlpha(info.color, 0.12) }}
                          >
                            <Icon size={18} style={{ color: info.color }} />
                          </div>

                          {/* Info */}
                          <div className="flex-1 min-w-0">
                            <p
                              className="text-[14px] font-medium truncate"
                              style={{ color: 'var(--color-text)' }}
                            >
                              {doc.nombre}
                            </p>
                            <p className="text-[13px] mt-0.5" style={{ color: 'var(--color-muted)' }}>
                              {info.label}
                              {doc.fecha_documento && (
                                <span style={{ opacity: 0.65 }}> · {formatFecha(doc.fecha_documento)}</span>
                              )}
                            </p>
                            {doc.notas && (
                              <p className="text-[12px] mt-0.5 truncate" style={{ color: 'var(--color-muted)', opacity: 0.7 }}>
                                {doc.notas}
                              </p>
                            )}
                          </div>

                          {/* Acciones */}
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <button
                              onClick={() => abrir(doc.documento_id)}
                              className="flex items-center justify-center w-8 h-8 rounded-md transition-colors"
                              title="Abrir"
                              style={{ color: 'var(--color-accent)' }}
                              onMouseEnter={e => (e.currentTarget.style.background = 'var(--color-accent-bg)')}
                              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                            >
                              <ExternalLink size={15} />
                            </button>
                            <button
                              onClick={() => eliminar(doc.documento_id, doc.nombre)}
                              className="flex items-center justify-center w-8 h-8 rounded-md transition-colors"
                              title="Eliminar"
                              style={{ color: 'var(--color-muted)' }}
                              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(248,81,73,0.12)'; e.currentTarget.style.color = '#f85149'; }}
                              onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--color-muted)'; }}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Footer lista */}
                <div style={{ borderTop: '1px solid var(--color-border)', flexShrink: 0, padding: '14px 24px' }}>
                  {error && (
                    <p className="text-[13px] mb-3" style={{ color: '#f85149' }}>{error}</p>
                  )}
                  <Button variant="primary" className="w-full" onClick={irAForm}>
                    <Upload size={15} />
                    Adjuntar documento
                  </Button>
                </div>
              </>
            )}

            {/* ── Vista: formulario de adjuntar ── */}
            {vista === 'form' && (
              <>
                <div className="flex-1 overflow-y-auto" style={{ minHeight: 0, padding: '24px 32px' }}>
                  <div className="flex flex-col gap-5">

                    {/* Selector de archivo */}
                    <div>
                      <p className="text-[13px] font-medium mb-2" style={{ color: 'var(--color-muted)' }}>
                        Archivo
                      </p>
                      {rutaOrigen ? (
                        <div
                          className="flex items-center gap-3 px-4 py-3 rounded-lg"
                          style={{
                            background: 'rgba(63,185,80,0.08)',
                            border: '1px solid rgba(63,185,80,0.3)',
                          }}
                        >
                          <FileText size={16} style={{ color: '#3fb950', flexShrink: 0 }} />
                          <span
                            className="flex-1 text-[13px] truncate"
                            style={{ color: 'var(--color-text)' }}
                            title={rutaOrigen}
                          >
                            {rutaOrigen.split(/[\\/]/).pop()}
                          </span>
                          <button
                            onClick={elegirArchivo}
                            className="text-[12px] flex-shrink-0 font-medium"
                            style={{ color: 'var(--color-accent)' }}
                          >
                            Cambiar
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={elegirArchivo}
                          className="w-full flex flex-col items-center justify-center gap-2 py-8 rounded-lg transition-colors"
                          style={{
                            border: '2px dashed var(--color-border)',
                            color: 'var(--color-muted)',
                            background: 'transparent',
                          }}
                          onMouseEnter={e => {
                            e.currentTarget.style.borderColor = 'var(--color-accent)';
                            e.currentTarget.style.color = 'var(--color-accent)';
                            e.currentTarget.style.background = 'var(--color-accent-bg)';
                          }}
                          onMouseLeave={e => {
                            e.currentTarget.style.borderColor = 'var(--color-border)';
                            e.currentTarget.style.color = 'var(--color-muted)';
                            e.currentTarget.style.background = 'transparent';
                          }}
                        >
                          <FolderOpen size={28} />
                          <span className="text-[14px] font-medium">Seleccionar archivo</span>
                          <span className="text-[12px]">Haz clic para examinar</span>
                        </button>
                      )}
                    </div>

                    <Input
                      label="Nombre del documento"
                      value={nombre}
                      onChange={e => setNombre(e.target.value)}
                      placeholder="Ej. Contrato de arrendamiento 2024"
                    />

                    <div className="grid grid-cols-2 gap-3">
                      <Select
                        label="Tipo"
                        value={tipo}
                        onChange={e => setTipo(e.target.value)}
                      >
                        {TIPOS_DOC.map(t => (
                          <SelectOption key={t.value} value={t.value}>{t.label}</SelectOption>
                        ))}
                      </Select>
                      <Input
                        label="Fecha del documento"
                        type="date"
                        value={fechaDoc}
                        onChange={e => setFechaDoc(e.target.value)}
                      />
                    </div>

                    <Textarea
                      label="Notas (opcional)"
                      value={notas}
                      onChange={e => setNotas(e.target.value)}
                      placeholder="Descripción breve…"
                      rows={2}
                    />

                    {error && (
                      <p className="text-[13px]" style={{ color: '#f85149' }}>{error}</p>
                    )}
                  </div>
                </div>

                <div
                  className="flex items-center justify-end gap-2"
                  style={{ borderTop: '1px solid var(--color-border)', flexShrink: 0, padding: '14px 24px' }}
                >
                  <Button variant="secondary" onClick={() => setVista('lista')}>
                    Cancelar
                  </Button>
                  <Button
                    variant="primary"
                    onClick={adjuntar}
                    disabled={!rutaOrigen || !nombre || guardando}
                  >
                    {guardando ? 'Guardando…' : 'Adjuntar'}
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
