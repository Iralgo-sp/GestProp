import { useEffect, useState, useCallback } from 'react';
import { FileText, Search, Trash2, Copy, Check, PencilLine, Mail } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge }      from '@/components/ui/badge';
import { Button }     from '@/components/ui/button';
import { Input, MoneyInput } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { confirm, message } from '@/components/ui/confirm-dialog';
import {
  facturas as api,
  email as apiEmail,
  type FacturaDetalle, type FacturaLineaItem,
} from '@/api';
import { eur, fDate, fMesAnio } from '@/lib/utils';
import { useSort } from '@/hooks/useSort';
import { SortTh } from '@/components/ui/SortTh';
import { useTitular } from '@/context/TitularContext';

// ── Tipo local (FacturaListItem del backend) ──────────────────

interface FacturaItem {
  id:                  number;
  codigo:              string;
  numero_completo:     string | null;
  contrato_id:         number | null;
  fecha_emision:       string | null;
  fecha_vencimiento:   string | null;
  periodo_desde:       string | null;
  periodo_hasta:       string | null;
  estado:              string;
  total:               number; // céntimos
  pendiente:           number; // céntimos
  // joins del backend
  arrendatario_id?:     number | null;
  arrendatario_nombre?: string | null;
  inmueble_nombre?:     string | null;
  inmueble_codigo?:     string | null;
  fecha_envio_email?:   string | null;
}

// ── Estado badge ─────────────────────────────────────────────

const ESTADO_VARIANT: Record<string, 'ok'|'warn'|'default'|'muted'|'danger'> = {
  borrador:      'default',
  emitida:       'warn',
  cobro_parcial: 'warn',
  cobrada:       'ok',
  rectificada:   'muted',
  anulada:       'danger',
};
const ESTADO_LABEL: Record<string, string> = {
  borrador:      'Borrador',
  emitida:       'Emitida',
  cobro_parcial: 'Parcialmente cobrada',
  cobrada:       'Cobrada',
  rectificada:   'Rectificada',
  anulada:       'Anulada',
};
const CONCEPTO_LABEL: Record<string, string> = {
  renta:             'Renta',
  gasto_repercutido: 'Gasto repercutido',
  ajuste:            'Ajuste',
  descuento:         'Descuento',
  otro:              'Otro',
};

function conceptoLabel(l: FacturaLineaItem) {
  if (l.concepto === 'otro' && l.calificacion_iva === 'no_sujeta') return 'Suplido';
  return CONCEPTO_LABEL[l.concepto] ?? l.concepto;
}

// ── Página ────────────────────────────────────────────────────

export function FacturacionPage() {
  const { activoId } = useTitular();
  const [items, setItems]   = useState<FacturaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listar(activoId);
      setItems(data as unknown as FacturaItem[]);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [activoId, filtroEstado]);

  useEffect(() => { load(); }, [load]);

  async function handleEliminarRow(e: React.MouseEvent, f: FacturaItem) {
    e.stopPropagation();
    const ok = await confirm(`¿Eliminar la factura "${f.numero_completo ?? f.codigo}"? Solo es posible si es la última emitida de su serie.`, { title: 'Eliminar factura', kind: 'warning' });
    if (!ok) return;
    try { await api.eliminar(f.id); await load(); }
    catch (err: any) { await message(err?.mensaje ?? String(err), { title: 'No se pudo eliminar', kind: 'error' }); }
  }

  async function handleDescartarRow(e: React.MouseEvent, f: FacturaItem) {
    e.stopPropagation();
    const ok = await confirm(`¿Descartar el borrador "${f.codigo}"? Se eliminará por completo y no podrás recuperarlo.`, { title: 'Descartar borrador', kind: 'warning' });
    if (!ok) return;
    try { await api.descartar_borrador(f.id); await load(); }
    catch (err: any) { await message(err?.mensaje ?? String(err), { title: 'No se pudo descartar', kind: 'error' }); }
  }

  async function handleAbrirPdfRow(e: React.MouseEvent, f: FacturaItem) {
    e.stopPropagation();
    try { await api.abrir_pdf(f.id); }
    catch (err: any) { await message(err?.mensaje ?? String(err), { title: 'No se pudo abrir el PDF', kind: 'error' }); }
  }

  async function handleEnviarEmailRow(e: React.MouseEvent, f: FacturaItem) {
    e.stopPropagation();
    try {
      const dest = await apiEmail.enviarFactura(f.id);
      await load();
      await message(`Factura enviada a ${dest}.`, { title: 'Email enviado', kind: 'info' });
    } catch (err: any) {
      await message(err?.mensaje ?? String(err), { title: 'Error al enviar el email', kind: 'error' });
    }
  }

  const filtered = items.filter(i => {
    const q = search.toLowerCase();
    const matchText = !q ||
      (i.codigo ?? '').toLowerCase().includes(q) ||
      (i.numero_completo ?? '').toLowerCase().includes(q) ||
      (i.arrendatario_nombre ?? '').toLowerCase().includes(q) ||
      (i.inmueble_codigo ?? '').toLowerCase().includes(q);
    const matchEstado = !filtroEstado || i.estado === filtroEstado;
    return matchText && matchEstado;
  });
  const { sorted, sortField, sortDir, onSort } = useSort(filtered, 'sort:facturacion');

  const ESTADOS = [
    { key: '',             label: 'Todas' },
    { key: 'borrador',     label: 'Borradores' },
    { key: 'emitida',      label: 'Emitidas' },
    { key: 'cobro_parcial',label: 'Parciales' },
    { key: 'cobrada',      label: 'Cobradas' },
  ];

  return (
    <>
      <PageHeader
        title="Facturación"
        subtitle={loading ? '' : `${filtered.length} factura${filtered.length !== 1 ? 's' : ''}`}
        popoutRuta="/facturacion"
      />

      <div className="border-b border-[#30363d] py-2.5 flex items-center gap-3" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
        <div className="flex items-center h-9 w-72 rounded-md border border-[#30363d] bg-[#0d1117] focus-within:border-[#58a6ff]" style={{ paddingLeft: '10px', paddingRight: '10px' }}>
          <Search size={15} className="text-[#484f58] shrink-0" style={{ marginRight: '8px' }} />
          <input type="text" placeholder="Buscar factura, arrendatario…" value={search} onChange={e => setSearch(e.target.value)} autoComplete="off"
            className="flex-1 min-w-0 bg-transparent text-[15px] text-[#e6edf3] placeholder:text-[#484f58] outline-none" />
        </div>
        <div className="flex gap-1.5">
          {ESTADOS.map(e => (
            <button key={e.key} onClick={() => setFiltroEstado(e.key)}
              className={`h-7 rounded px-2.5 text-[14px] font-medium transition-colors
                ${filtroEstado === e.key
                  ? 'bg-[#1f6feb] text-white'
                  : 'text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]'
                }`}
            >
              {e.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-[#484f58] text-[16px]">Cargando…</div>
        ) : filtered.length === 0 ? (
          <EmptyState />
        ) : (
          <table className="w-full text-[16px]">
            <thead className="sticky top-0 z-10 bg-[#0d1117]">
              <tr className="border-b border-[#30363d] text-left">
                {(['Número','Fecha emisión','Período','Inmueble / Arrendatario','Importe','Pendiente','Estado',''] as const).map((h, i) => {
                  const keys = ['numero_completo','fecha_emision','periodo_desde','arrendatario_nombre','total','pendiente','estado',null];
                  return <SortTh key={h||'actions'} label={h} sortKey={keys[i]} current={sortField} dir={sortDir} onSort={onSort}
                    className={`px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58] ${h === 'Importe' || h === 'Pendiente' ? 'text-right' : ''}`}
                    style={i === 0 ? { paddingLeft: '32px' } : h === 'Estado' ? { paddingLeft: '48px' } : undefined}
                  />;
                })}
              </tr>
            </thead>
            <tbody>
              {sorted.map(f => {
                const vencida = f.pendiente > 0 && f.fecha_vencimiento && f.fecha_vencimiento < new Date().toISOString().slice(0,10);
                return (
                  <tr key={f.id} onClick={() => setSelectedId(f.id)}
                    className="group border-b border-[#21262d] hover:bg-[#161b22] transition-colors cursor-pointer">
                    <td className="px-8 py-3" style={{ paddingLeft: '32px' }}>
                      <span className="font-mono text-[15px] text-[#e6edf3] font-medium">
                        {f.numero_completo ?? f.codigo}
                      </span>
                    </td>
                    <td className="px-8 py-3 text-[#8b949e]">{fDate(f.fecha_emision)}</td>
                    <td className="px-8 py-3 text-[15px] text-[#8b949e]">
                      {fMesAnio(f.periodo_desde)}
                    </td>
                    <td className="px-8 py-3">
                      {f.inmueble_codigo && <p className="text-[14px] text-[#484f58]">{f.inmueble_codigo}</p>}
                      <p className="text-[#e6edf3]">{f.arrendatario_nombre ?? '—'}</p>
                    </td>
                    <td className="px-8 py-3 tabular-nums text-right font-medium text-[#e6edf3]">
                      {eur(f.total)}
                    </td>
                    <td className={`px-8 py-3 tabular-nums text-right font-medium ${
                      f.pendiente <= 0 ? 'text-[#3fb950]' : vencida ? 'text-[#f85149]' : 'text-[#d29922]'
                    }`}>
                      {f.pendiente <= 0 ? '—' : eur(f.pendiente)}
                    </td>
                    <td className="px-8 py-3" style={{ paddingLeft: '48px' }}>
                      <Badge
                        variant={ESTADO_VARIANT[f.estado] ?? 'muted'}
                        className={f.estado === 'borrador' ? 'border-dashed' : undefined}
                        style={f.estado === 'borrador' ? { color: '#2563eb', backgroundColor: 'rgba(37,99,235,0.1)', borderColor: 'rgba(37,99,235,0.4)' } : undefined}
                      >
                        {ESTADO_LABEL[f.estado] ?? f.estado}
                      </Badge>
                    </td>
                    <td className="px-8 py-3">
                      <div className="flex items-center gap-1.5">
                        {f.estado === 'borrador' ? (
                          <button onClick={e => handleDescartarRow(e, f)} title="Descartar borrador" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                            <Trash2 size={15} />
                          </button>
                        ) : (
                          <>
                            <button onClick={e => handleAbrirPdfRow(e, f)} title="Ver PDF" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#58a6ff]/10 hover:text-[#58a6ff]">
                              <FileText size={15} />
                            </button>
                            <button
                              onClick={e => handleEnviarEmailRow(e, f)}
                              title={f.fecha_envio_email ? `Enviado el ${fDate(f.fecha_envio_email)} · Enviar de nuevo` : 'Enviar por email'}
                              className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${
                                f.fecha_envio_email
                                  ? 'text-[#3fb950] hover:bg-[#3fb950]/10'
                                  : 'text-[#8b949e] hover:bg-[#58a6ff]/10 hover:text-[#58a6ff]'
                              }`}
                            >
                              <Mail size={15} />
                            </button>
                            <button onClick={e => handleEliminarRow(e, f)} title="Eliminar factura" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {selectedId != null && (
        <FacturaDetailDialog
          facturaId={selectedId}
          onClose={() => setSelectedId(null)}
          onNavigate={setSelectedId}
          onChanged={load}
        />
      )}
    </>
  );
}

// ── Diálogo de detalle / edición ──────────────────────────────

function FacturaDetailDialog({ facturaId, onClose, onNavigate, onChanged }: {
  facturaId:  number;
  onClose:    () => void;
  onNavigate: (id: number) => void;
  onChanged:  () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [detalle, setDetalle] = useState<FacturaDetalle | null>(null);
  const [lineas, setLineas]   = useState<FacturaLineaItem[]>([]);
  const [vencimiento, setVencimiento] = useState('');
  const [notas, setNotas] = useState('');
  const [nuevaLineaOpen, setNuevaLineaOpen] = useState(false);
  const [savingLinea, setSavingLinea] = useState(false);
  const [lineaForm, setLineaForm] = useState({
    concepto: 'gasto_repercutido', descripcion: '', importe_euros: '', iva_pct: '21', retencion_pct: '0',
  });
  const [editandoLineaId, setEditandoLineaId] = useState<number | null>(null);
  const [editLineaForm, setEditLineaForm] = useState({
    descripcion: '', importe_euros: '', iva_pct: '21', retencion_pct: '0', calificacion_iva: 'gravada',
  });
  const [emitirOpen, setEmitirOpen] = useState(false);
  const [fechaEmision, setFechaEmision] = useState(() => new Date().toISOString().slice(0, 10));
  const [emitiendo, setEmitiendo] = useState(false);
  const { activoId } = useTitular();
  const [rectificarOpen, setRectificarOpen] = useState(false);
  const [motivoRectificacion, setMotivoRectificacion] = useState('');
  const [rectificando, setRectificando] = useState(false);
  const [hashCopiado, setHashCopiado] = useState<'datos' | 'pdf' | null>(null);

  async function handleCopiarHash(valor: string, cual: 'datos' | 'pdf') {
    try {
      await navigator.clipboard.writeText(valor);
      setHashCopiado(cual);
      setTimeout(() => setHashCopiado(null), 2000);
    } catch (e) { console.error(e); }
  }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [d, l] = await Promise.all([api.obtener(facturaId), api.lineas(facturaId)]);
      setDetalle(d);
      setLineas(l);
      setVencimiento(d.fecha_vencimiento ?? '');
      setNotas(d.notas ?? '');
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [facturaId]);

  useEffect(() => { load(); }, [load]);

  const esBorrador = detalle?.estado === 'borrador';
  const puedeRectificar = !!detalle
    && ['emitida', 'cobro_parcial', 'cobrada'].includes(detalle.estado)
    && detalle.factura_rectificativa_id == null;

  async function guardarCabecera(cambios: { fecha_vencimiento?: string | null; notas?: string | null }) {
    try { await api.actualizar_cabecera(facturaId, cambios); onChanged(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar', kind: 'error' }); }
  }

  async function handleAddLinea() {
    if (!lineaForm.importe_euros) return;
    setSavingLinea(true);
    try {
      const esSuplido = lineaForm.concepto === 'suplido';
      await api.agregar_linea({
        factura_id:       facturaId,
        concepto:         esSuplido ? 'otro' : lineaForm.concepto,
        descripcion:      lineaForm.descripcion || (esSuplido ? 'Suplido' : null),
        cantidad:         100,
        precio_unitario:  Math.round(parseFloat(lineaForm.importe_euros) * 100),
        tipo_iva:         esSuplido ? 0 : Math.round(parseFloat(lineaForm.iva_pct || '0') * 100),
        calificacion_iva: esSuplido ? 'no_sujeta' : 'gravada',
        tipo_retencion:   Math.round(parseFloat(lineaForm.retencion_pct || '0') * 100),
      });
      setNuevaLineaOpen(false);
      setLineaForm({ concepto: 'gasto_repercutido', descripcion: '', importe_euros: '', iva_pct: '21', retencion_pct: '0' });
      await load();
      onChanged();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo añadir la línea', kind: 'error' });
    } finally { setSavingLinea(false); }
  }

  function abrirEditarLinea(l: FacturaLineaItem) {
    setEditandoLineaId(l.id);
    setEditLineaForm({
      descripcion:      l.descripcion ?? '',
      importe_euros:    (l.precio_unitario / 100).toFixed(2),
      iva_pct:          (l.tipo_iva / 100).toString(),
      retencion_pct:    (l.tipo_retencion / 100).toString(),
      calificacion_iva: l.calificacion_iva,
    });
  }

  async function handleGuardarLinea(id: number) {
    if (!editLineaForm.importe_euros) return;
    setSavingLinea(true);
    try {
      await api.actualizar_linea(id, {
        descripcion:     editLineaForm.descripcion || null,
        precio_unitario: Math.round(parseFloat(editLineaForm.importe_euros) * 100),
        tipo_iva:        editLineaForm.calificacion_iva === 'no_sujeta' ? 0 : Math.round(parseFloat(editLineaForm.iva_pct || '0') * 100),
        tipo_retencion:  Math.round(parseFloat(editLineaForm.retencion_pct || '0') * 100),
      });
      setEditandoLineaId(null);
      await load();
      onChanged();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar la línea', kind: 'error' });
    } finally { setSavingLinea(false); }
  }

  async function handleEliminarLinea(id: number) {
    const ok = await confirm('¿Eliminar esta línea de la factura?', { title: 'Eliminar línea', kind: 'warning' });
    if (!ok) return;
    try { await api.eliminar_linea(id); await load(); onChanged(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo eliminar', kind: 'error' }); }
  }

  async function handleDescartar() {
    const ok = await confirm('¿Descartar este borrador? Se eliminará por completo y no podrás recuperarlo.', { title: 'Descartar borrador', kind: 'warning' });
    if (!ok) return;
    try { await api.descartar_borrador(facturaId); onChanged(); onClose(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo descartar', kind: 'error' }); }
  }

  async function handleEmitir() {
    setEmitiendo(true);
    try {
      await api.emitir(facturaId, fechaEmision);
      setEmitirOpen(false);
      onChanged();
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo emitir', kind: 'error' });
    } finally { setEmitiendo(false); }
  }

  async function handleRectificar() {
    if (!motivoRectificacion.trim()) return;
    setRectificando(true);
    try {
      const borrador = await api.rectificar(facturaId, motivoRectificacion.trim());
      setRectificarOpen(false);
      setMotivoRectificacion('');
      onChanged();
      onNavigate(borrador.id);
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo rectificar', kind: 'error' });
    } finally { setRectificando(false); }
  }

  return (
    <Dialog open onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent
        title={detalle ? (detalle.numero_completo ?? detalle.codigo) : 'Factura'}
        description={detalle
          ? `${ESTADO_LABEL[detalle.estado] ?? detalle.estado}${detalle.periodo_desde ? ` · ${detalle.periodo_desde} – ${detalle.periodo_hasta}` : ''}`
          : undefined}
        className="max-w-2xl"
      >
        {loading || !detalle ? (
          <div className="py-8 text-center text-[15px] text-[#484f58]">Cargando…</div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4 text-[15px]">
              <div><p className="text-[#484f58]">Arrendatario</p><p className="text-[#e6edf3]">{detalle.arrendatario_nombre ?? '—'}</p></div>
              <div><p className="text-[#484f58]">Inmueble</p><p className="text-[#e6edf3]">{detalle.inmueble_direccion ?? '—'}</p></div>
            </div>

            {detalle.es_rectificativa && detalle.factura_rectificada_id != null && (
              <div className="rounded-md border border-[#58a6ff]/40 bg-[#58a6ff]/10 px-3 py-2.5 text-[15px] text-[#58a6ff]">
                Rectificativa de <button onClick={() => onNavigate(detalle.factura_rectificada_id!)} className="underline hover:no-underline">{detalle.factura_rectificada_codigo}</button>
                {detalle.motivo_rectificacion && <> · {detalle.motivo_rectificacion}</>}
              </div>
            )}
            {detalle.factura_rectificativa_id != null && (
              <div className="rounded-md border border-[#d29922]/40 bg-[#d29922]/10 px-3 py-2.5 text-[15px] text-[#d29922]">
                Esta factura ha sido rectificada — ver la{' '}
                <button onClick={() => onNavigate(detalle.factura_rectificativa_id!)} className="underline hover:no-underline">factura rectificativa</button>.
              </div>
            )}

            {esBorrador ? (
              <div className="grid grid-cols-2 gap-4">
                <Input label="Fecha de vencimiento" type="date" value={vencimiento}
                  onChange={e => setVencimiento(e.target.value)}
                  onBlur={() => guardarCabecera({ fecha_vencimiento: vencimiento || null })} />
                <Input label="Notas" value={notas}
                  onChange={e => setNotas(e.target.value)}
                  onBlur={() => guardarCabecera({ notas: notas || null })} />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 text-[15px]">
                <div><p className="text-[#484f58]">Fecha de emisión</p><p className="text-[#e6edf3]">{fDate(detalle.fecha_emision)}</p></div>
                <div><p className="text-[#484f58]">Vencimiento</p><p className="text-[#e6edf3]">{fDate(detalle.fecha_vencimiento)}</p></div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[14px] font-medium text-[#8b949e]">Líneas</p>
                {esBorrador && (
                  <button onClick={() => setNuevaLineaOpen(v => !v)} className="text-[14px] text-[#58a6ff] hover:underline">
                    + Añadir línea
                  </button>
                )}
              </div>
              <div className="rounded-md border border-[#30363d] divide-y divide-[#21262d]" style={{ padding: '8px 12px' }}>
                {lineas.map(l => editandoLineaId === l.id ? (
                  <div key={l.id} className="flex flex-col gap-2 px-3 py-3">
                    <Input label="Descripción" value={editLineaForm.descripcion}
                      onChange={e => setEditLineaForm(f => ({ ...f, descripcion: e.target.value }))}
                      placeholder="Alquiler correspondiente al inmueble ubicado en…" />
                    <div className="grid grid-cols-3 gap-2">
                      <MoneyInput label="Importe (€)" value={editLineaForm.importe_euros}
                        onChange={v => setEditLineaForm(f => ({ ...f, importe_euros: v }))} />
                      {editLineaForm.calificacion_iva !== 'no_sujeta' && (
                        <>
                          <Input label="IVA (%)" type="number" min="0" max="21" value={editLineaForm.iva_pct}
                            onChange={e => setEditLineaForm(f => ({ ...f, iva_pct: e.target.value }))} />
                          <Input label="Retención (%)" type="number" min="0" value={editLineaForm.retencion_pct}
                            onChange={e => setEditLineaForm(f => ({ ...f, retencion_pct: e.target.value }))} />
                        </>
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <Button size="sm" variant="secondary" onClick={() => setEditandoLineaId(null)}>Cancelar</Button>
                      <Button size="sm" variant="primary" onClick={() => handleGuardarLinea(l.id)} disabled={savingLinea}>
                        {savingLinea ? 'Guardando…' : 'Guardar'}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div key={l.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-[15px]">
                    <div className="flex-1 min-w-0">
                      <p className="text-[#e6edf3]">{l.descripcion ?? conceptoLabel(l)}</p>
                      {l.tipo_iva > 0 && (
                        <p className="text-[14px] text-[#484f58]">IVA {l.tipo_iva / 100}%</p>
                      )}
                    </div>
                    <span className="text-[#e6edf3] font-medium tabular-nums shrink-0">{eur(l.base)}</span>
                    {esBorrador && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button onClick={() => abrirEditarLinea(l)} title="Editar línea" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]">
                          <PencilLine size={14} />
                        </button>
                        <button onClick={() => handleEliminarLinea(l.id)} title="Eliminar línea" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {lineas.length === 0 && (
                  <p className="px-3 py-3 text-[15px] text-[#484f58]">Sin líneas</p>
                )}
              </div>

              {esBorrador && nuevaLineaOpen && (
                <div className="mt-2 rounded-md border border-[#30363d] p-3 flex flex-col gap-3">
                  <div className="grid grid-cols-2 gap-2">
                    <Select label="Concepto" value={lineaForm.concepto} onChange={e => setLineaForm(f => ({ ...f, concepto: e.target.value }))}>
                      <SelectOption value="gasto_repercutido">Gasto repercutido</SelectOption>
                      <SelectOption value="suplido">Suplido (no sujeto a IVA)</SelectOption>
                      <SelectOption value="ajuste">Ajuste</SelectOption>
                      <SelectOption value="descuento">Descuento</SelectOption>
                      <SelectOption value="otro">Otro</SelectOption>
                    </Select>
                    <MoneyInput label="Importe (€)" value={lineaForm.importe_euros}
                      onChange={v => setLineaForm(f => ({ ...f, importe_euros: v }))}
                      placeholder={lineaForm.concepto === 'descuento' ? '-50,00' : '0,00'} />
                  </div>
                  <Input label="Descripción" value={lineaForm.descripcion}
                    onChange={e => setLineaForm(f => ({ ...f, descripcion: e.target.value }))}
                    placeholder="Comunidad de propietarios, IBI…" />
                  {lineaForm.concepto !== 'suplido' && (
                    <div className="grid grid-cols-2 gap-2">
                      <Input label="IVA (%)" type="number" min="0" max="21" value={lineaForm.iva_pct}
                        onChange={e => setLineaForm(f => ({ ...f, iva_pct: e.target.value }))} />
                      <Input label="Retención (%)" type="number" min="0" value={lineaForm.retencion_pct}
                        onChange={e => setLineaForm(f => ({ ...f, retencion_pct: e.target.value }))} />
                    </div>
                  )}
                  <Button size="sm" variant="primary" onClick={handleAddLinea} disabled={savingLinea} className="self-end">
                    {savingLinea ? 'Añadiendo…' : 'Añadir línea'}
                  </Button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between rounded-md bg-[#161b22] border border-[#30363d] py-2.5 text-[15px]" style={{ paddingLeft: '12px', paddingRight: '12px' }}>
              <span className="text-[#484f58]">
                {eur(detalle.base_total)} base
                {detalle.cuota_iva_total !== 0 && ` + ${eur(detalle.cuota_iva_total)} IVA`}
                {detalle.retencion_total !== 0 && ` − ${eur(detalle.retencion_total)} ret.`}
              </span>
              <span className="font-medium text-[#e6edf3]">= {eur(detalle.total)}</span>
            </div>

            {!esBorrador && (
              <div className="flex items-center justify-between text-[15px]">
                <span className="text-[#8b949e]">Pendiente de cobro</span>
                <span className={detalle.pendiente > 0 ? 'text-[#d29922] font-medium' : 'text-[#3fb950]'}>
                  {detalle.pendiente > 0 ? eur(detalle.pendiente) : 'Cobrada'}
                </span>
              </div>
            )}

            {!esBorrador && (
              <div className="flex items-center justify-between text-[15px]">
                <span className="text-[#8b949e]">Documento</span>
                {detalle.pdf_ruta ? (
                  <button onClick={() => api.abrir_pdf(facturaId).catch(async (e: any) => message(e?.mensaje ?? String(e), { title: 'No se pudo abrir el PDF', kind: 'error' }))}
                    className="text-[#58a6ff] hover:underline">
                    Ver PDF
                  </button>
                ) : (
                  <span className="text-[#484f58]">Sin PDF generado</span>
                )}
              </div>
            )}

            {!esBorrador && detalle.hash_registro && (
              <div className="flex items-center justify-between gap-3 text-[15px]">
                <span className="text-[#8b949e] shrink-0" title="Hash de los datos de la factura (cabecera + líneas), impreso también en el PDF">
                  Huella de los datos
                </span>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[13px] text-[#484f58] truncate" title={detalle.hash_registro}>
                    {detalle.hash_registro}
                  </span>
                  <button onClick={() => handleCopiarHash(detalle.hash_registro!, 'datos')} title="Copiar huella completa" className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]">
                    {hashCopiado === 'datos' ? <Check size={14} className="text-[#3fb950]" /> : <Copy size={14} />}
                  </button>
                </div>
              </div>
            )}

            {!esBorrador && detalle.pdf_hash && (
              <div className="flex items-center justify-between gap-3 text-[15px]">
                <span className="text-[#8b949e] shrink-0" title="Hash del propio archivo PDF generado; no aparece dentro del PDF porque cambiaría el archivo al imprimirlo">
                  Huella del archivo PDF
                </span>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[13px] text-[#484f58] truncate" title={detalle.pdf_hash}>
                    {detalle.pdf_hash}
                  </span>
                  <button onClick={() => handleCopiarHash(detalle.pdf_hash!, 'pdf')} title="Copiar huella completa" className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]">
                    {hashCopiado === 'pdf' ? <Check size={14} className="text-[#3fb950]" /> : <Copy size={14} />}
                  </button>
                </div>
              </div>
            )}

            {esBorrador && emitirOpen && (
              <div className="rounded-md border border-[#58a6ff]/40 bg-[#58a6ff]/10 p-3 flex flex-col gap-3">
                <Input label="Fecha de emisión" type="date" value={fechaEmision} onChange={e => setFechaEmision(e.target.value)} />
                <div className="flex items-center justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEmitirOpen(false)}>Cancelar</Button>
                  <Button size="sm" variant="primary" onClick={handleEmitir} disabled={emitiendo}>
                    {emitiendo ? 'Emitiendo…' : 'Confirmar emisión'}
                  </Button>
                </div>
              </div>
            )}

            {rectificarOpen && (
              <div className="rounded-md border border-[#f85149]/40 bg-[#f85149]/10 p-3 flex flex-col gap-3">
                <Input label="Motivo de la rectificación" required value={motivoRectificacion}
                  onChange={e => setMotivoRectificacion(e.target.value)}
                  placeholder="Error en el importe, cambio de renta con efecto retroactivo…" />
                <p className="text-[14px] text-[#8b949e]">
                  Se creará un borrador que anula esta factura (líneas en negativo); podrás corregir el importe antes de emitirlo.
                </p>
                <div className="flex items-center justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setRectificarOpen(false)}>Cancelar</Button>
                  <Button size="sm" variant="danger" onClick={handleRectificar} disabled={rectificando || !motivoRectificacion.trim()}>
                    {rectificando ? 'Creando…' : 'Crear rectificativa'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          {esBorrador && (
            <Button size="sm" variant="danger" onClick={handleDescartar}>Descartar borrador</Button>
          )}
          {puedeRectificar && !rectificarOpen && (
            <Button size="sm" variant="danger" onClick={() => setRectificarOpen(true)}>Rectificar factura</Button>
          )}
          <DialogClose asChild><Button size="sm" variant="secondary">Cerrar</Button></DialogClose>
          {esBorrador && !emitirOpen && (
            <Button size="sm" variant="primary" onClick={() => {
              const mesAnio = detalle?.periodo_desde ? detalle.periodo_desde.slice(0, 7) : new Date().toISOString().slice(0, 7);
              setFechaEmision(`${mesAnio}-01`);
              setEmitirOpen(true);
            }}>Emitir factura</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <FileText size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[16px] font-medium text-[#8b949e]">Sin facturas todavía</p>
        <p className="text-[15px] text-[#484f58] mt-1">Las facturas se generan desde los contratos activos</p>
      </div>
    </div>
  );
}
