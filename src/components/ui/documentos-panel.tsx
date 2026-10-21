import { useState, useEffect, useCallback } from 'react';
import { Paperclip, Upload, Trash2, ExternalLink, FileText } from 'lucide-react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { documentos, type DocItem } from '../../api';

interface Props {
  entidadTipo: 'inmueble' | 'contrato' | 'arrendatario' | 'titular' | 'proveedor' | 'incidencia';
  entidadId: number;
}

const TIPOS_DOC = [
  { value: 'escritura',        label: 'Escritura' },
  { value: 'contrato',         label: 'Contrato' },
  { value: 'dni',              label: 'DNI / Pasaporte' },
  { value: 'recibo',           label: 'Recibo' },
  { value: 'factura',          label: 'Factura' },
  { value: 'presupuesto',      label: 'Presupuesto' },
  { value: 'seguro',           label: 'Seguro' },
  { value: 'licencia',         label: 'Licencia / Permiso' },
  { value: 'certificado',      label: 'Certificado' },
  { value: 'otro',             label: 'Otro' },
];

export function DocumentosBtn({ entidadTipo, entidadId }: Props) {
  const [open, setOpen] = useState(false);
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [rutaOrigen, setRutaOrigen] = useState('');
  const [tipo, setTipo] = useState('otro');
  const [nombre, setNombre] = useState('');
  const [fechaDoc, setFechaDoc] = useState('');
  const [notas, setNotas] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    try {
      const items = await documentos.listar_entidad(entidadTipo, entidadId);
      setDocs(items);
    } catch (e: any) {
      setError(e?.mensaje ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [open, entidadTipo, entidadId]);

  useEffect(() => { cargar(); }, [cargar]);

  async function elegirArchivo() {
    const selected = await openDialog({ multiple: false, title: 'Seleccionar documento' });
    if (!selected) return;
    const ruta = typeof selected === 'string' ? selected : selected;
    setRutaOrigen(ruta);
    if (!nombre) {
      const base = (ruta as string).split(/[\\/]/).pop() ?? '';
      setNombre(base.replace(/\.[^/.]+$/, ''));
    }
  }

  async function adjuntar() {
    if (!rutaOrigen || !nombre) return;
    setGuardando(true);
    setError(null);
    try {
      const doc = await documentos.adjuntar(
        entidadTipo, entidadId, rutaOrigen, tipo, nombre,
        fechaDoc || null, notas || null,
      );
      setDocs(prev => [doc, ...prev]);
      setMostrarForm(false);
      setRutaOrigen(''); setNombre(''); setTipo('otro'); setFechaDoc(''); setNotas('');
    } catch (e: any) {
      setError(e?.mensaje ?? String(e));
    } finally {
      setGuardando(false);
    }
  }

  async function eliminar(id: number) {
    try {
      await documentos.eliminar(id);
      setDocs(prev => prev.filter(d => d.documento_id !== id));
    } catch (e: any) {
      setError(e?.mensaje ?? String(e));
    }
  }

  async function abrir(id: number) {
    try {
      await documentos.abrir(id);
    } catch (e: any) {
      setError(e?.mensaje ?? String(e));
    }
  }

  const count = docs.length;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded text-sm font-medium transition-colors"
        style={{
          background: count > 0 ? 'rgba(88,166,255,0.12)' : 'transparent',
          color: count > 0 ? '#58a6ff' : '#8b949e',
          border: `1px solid ${count > 0 ? 'rgba(88,166,255,0.3)' : '#30363d'}`,
        }}
        title="Documentos adjuntos"
      >
        <Paperclip size={14} />
        {count > 0 && <span>{count}</span>}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ background: 'rgba(0,0,0,0.6)' }}
          onClick={e => { if (e.target === e.currentTarget) setOpen(false); }}
        >
          <div
            className="w-full max-w-lg rounded-lg shadow-xl flex flex-col"
            style={{ background: '#161b22', border: '1px solid #30363d', maxHeight: '80vh' }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: '1px solid #30363d' }}>
              <h2 className="text-base font-semibold" style={{ color: '#e6edf3' }}>Documentos adjuntos</h2>
              <button onClick={() => setOpen(false)} className="text-sm px-2 py-1.5 rounded" style={{ color: '#8b949e' }}>✕</button>
            </div>

            {/* Listado */}
            <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2">
              {loading && <p className="text-sm" style={{ color: '#8b949e' }}>Cargando…</p>}
              {!loading && docs.length === 0 && (
                <p className="text-sm text-center py-4" style={{ color: '#8b949e' }}>Sin documentos adjuntos</p>
              )}
              {docs.map(doc => (
                <div
                  key={doc.documento_id}
                  className="flex items-start gap-3 p-3 rounded"
                  style={{ background: '#0d1117', border: '1px solid #30363d' }}
                >
                  <FileText size={17} style={{ color: '#58a6ff', flexShrink: 0, marginTop: 1 }} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate" style={{ color: '#e6edf3' }}>{doc.nombre}</p>
                    <p className="text-sm" style={{ color: '#8b949e' }}>
                      {TIPOS_DOC.find(t => t.value === doc.tipo)?.label ?? doc.tipo}
                      {doc.fecha_documento && ` · ${doc.fecha_documento}`}
                    </p>
                    {doc.notas && <p className="text-sm mt-0.5 truncate" style={{ color: '#8b949e' }}>{doc.notas}</p>}
                  </div>
                  <div className="flex gap-1.5 flex-shrink-0">
                    <button
                      onClick={() => abrir(doc.documento_id)}
                      className="p-1 rounded hover:bg-white/5"
                      title="Abrir"
                    >
                      <ExternalLink size={15} style={{ color: '#58a6ff' }} />
                    </button>
                    <button
                      onClick={() => eliminar(doc.documento_id)}
                      className="p-1 rounded hover:bg-red-900/20"
                      title="Eliminar"
                    >
                      <Trash2 size={15} style={{ color: '#f85149' }} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Formulario de adjuntar */}
            {mostrarForm ? (
              <div className="px-5 py-3 space-y-3" style={{ borderTop: '1px solid #30363d' }}>
                {/* Selección de archivo */}
                <div className="flex gap-2 items-center">
                  <input
                    readOnly
                    value={rutaOrigen}
                    placeholder="Selecciona un archivo…"
                    className="flex-1 text-sm py-2 rounded"
                    style={{ background: '#0d1117', border: '1px solid #30363d', color: '#e6edf3', paddingLeft: '10px', paddingRight: '10px' }}
                  />
                  <button
                    onClick={elegirArchivo}
                    className="px-3 py-2 rounded text-sm font-medium flex items-center gap-1.5"
                    style={{ background: '#21262d', border: '1px solid #30363d', color: '#e6edf3' }}
                  >
                    <Upload size={14} /> Examinar
                  </button>
                </div>
                {/* Nombre */}
                <input
                  value={nombre}
                  onChange={e => setNombre(e.target.value)}
                  placeholder="Nombre del documento"
                  className="w-full text-sm py-2 rounded"
                  style={{ background: '#0d1117', border: '1px solid #30363d', color: '#e6edf3', paddingLeft: '10px', paddingRight: '10px' }}
                />
                {/* Tipo + fecha */}
                <div className="flex gap-2">
                  <select
                    value={tipo}
                    onChange={e => setTipo(e.target.value)}
                    className="flex-1 text-sm py-2 rounded"
                    style={{ background: '#0d1117', border: '1px solid #30363d', color: '#e6edf3', paddingLeft: '10px', paddingRight: '10px' }}
                  >
                    {TIPOS_DOC.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={fechaDoc}
                    onChange={e => setFechaDoc(e.target.value)}
                    className="w-36 text-sm py-2 rounded"
                    style={{ background: '#0d1117', border: '1px solid #30363d', color: '#e6edf3', paddingLeft: '10px', paddingRight: '10px' }}
                  />
                </div>
                {/* Notas */}
                <input
                  value={notas}
                  onChange={e => setNotas(e.target.value)}
                  placeholder="Notas (opcional)"
                  className="w-full text-sm py-2 rounded"
                  style={{ background: '#0d1117', border: '1px solid #30363d', color: '#e6edf3', paddingLeft: '10px', paddingRight: '10px' }}
                />
                {/* Botones */}
                <div className="flex gap-2 justify-end">
                  <button
                    onClick={() => { setMostrarForm(false); setError(null); }}
                    className="px-3 py-2 rounded text-sm"
                    style={{ background: '#21262d', border: '1px solid #30363d', color: '#8b949e' }}
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={adjuntar}
                    disabled={!rutaOrigen || !nombre || guardando}
                    className="px-3 py-2 rounded text-sm font-medium"
                    style={{
                      background: (!rutaOrigen || !nombre || guardando) ? '#21262d' : '#1f6feb',
                      border: '1px solid transparent',
                      color: (!rutaOrigen || !nombre || guardando) ? '#8b949e' : '#fff',
                    }}
                  >
                    {guardando ? 'Guardando…' : 'Adjuntar'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="px-5 py-3" style={{ borderTop: '1px solid #30363d' }}>
                {error && <p className="text-sm mb-2" style={{ color: '#f85149' }}>{error}</p>}
                <button
                  onClick={() => { setMostrarForm(true); setError(null); }}
                  className="flex items-center gap-2 text-sm font-medium px-3 py-2 rounded w-full justify-center"
                  style={{ background: '#21262d', border: '1px solid #30363d', color: '#e6edf3' }}
                >
                  <Upload size={15} /> Adjuntar documento
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
