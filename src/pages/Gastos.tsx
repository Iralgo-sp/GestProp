import { useEffect, useState, useCallback } from 'react';
import {
  Plus, ArrowUpCircle, Search, CalendarClock, CheckCircle2, Clock, XCircle, Pause, Play, Flag, Trash2,
  Paperclip, FileText, ExternalLink, Pencil, BookOpen,
} from 'lucide-react';
import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Badge }       from '@/components/ui/badge';
import { Input, Textarea, MoneyInput } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { confirm, message } from '@/components/ui/confirm-dialog';
import {
  gastos as api, proveedores as apiProv, previsiones as apiPrev, documentos as apiDocs,
  contabilidad as apiContabilidad, config as apiConfig, inmuebles as apiInmuebles,
  type GastoRegistrarInput, type GastoLineaInput, type GastoListItem, type DocItem,
  type PrevisionListItem, type PrevisionInput, type PrevisionEdicion, type OcurrenciaPendiente,
  type GastoDetalle, type CuentaContableItem,
} from '@/api';
import { open as openFileDialog } from '@tauri-apps/plugin-dialog';
import type { Proveedor, Categoria, Inmueble } from '@/types';
import { useTitular } from '@/context/TitularContext';
import { eur, fDate } from '@/lib/utils';
import { useSort } from '@/hooks/useSort';
import { SortTh } from '@/components/ui/SortTh';

const TIPO_LABEL: Record<string, string> = {
  factura:             'Factura',
  factura_simplificada:'Factura simpl.',
  recibo:              'Recibo',
  tributo:             'Tributo',
  otro:                'Otro',
};
const ESTADO_VARIANT: Record<string, 'ok'|'warn'|'default'|'muted'|'danger'> = {
  borrador:    'muted',
  registrado:  'ok',
  anulado:     'danger',
};

const PERIODICIDAD_LABEL: Record<string, string> = {
  mensual:     'Mensual',
  trimestral:  'Trimestral',
  semestral:   'Semestral',
  anual:       'Anual',
  puntual:     'Puntual',
};

// ── Página ────────────────────────────────────────────────────

export function GastosPage() {
  const { activoId, activo } = useTitular();
  const [tab, setTab] = useState<'gastos' | 'previsiones'>('gastos');
  const [cuentasContables, setCuentasContables] = useState<CuentaContableItem[]>([]);
  const [contabilizando, setContabilizando] = useState<GastoListItem | null>(null);
  const [cuentaPrompt, setCuentaPrompt] = useState('');
  const [cuentaRetencionPrompt, setCuentaRetencionPrompt] = useState('');

  useEffect(() => {
    if (activoId && activo?.contabilidad_activa) {
      // Solo cuentas "posteables" (8 dígitos) — las de grupo no aceptan
      // apuntes directamente, ver exigir_cuenta_postable en el backend.
      apiContabilidad.listarPlanCuentas(activoId).then(cs => setCuentasContables(cs.filter(c => c.codigo.length === 8))).catch(() => {});
    } else {
      setCuentasContables([]);
    }
  }, [activoId, activo?.contabilidad_activa]);

  async function handleContabilizar(g: GastoListItem) {
    if (g.proveedor_id && activoId) {
      try {
        const actual = await apiProv.obtenerCuenta(g.proveedor_id, activoId, 'gasto');
        if (actual) {
          await api.contabilizar(g.id);
          await load();
          return;
        }
      } catch (e) { console.error(e); }
    }
    if (activoId) {
      try { setCuentasContables((await apiContabilidad.listarPlanCuentas(activoId)).filter(c => c.codigo.length === 8)); }
      catch (e) { console.error(e); }
    }
    setCuentaPrompt('');
    setCuentaRetencionPrompt('');
    setContabilizando(g);
  }

  async function handleConfirmarContabilizar() {
    if (!contabilizando || !cuentaPrompt) return;
    try {
      await api.contabilizar(contabilizando.id, Number(cuentaPrompt), cuentaRetencionPrompt ? Number(cuentaRetencionPrompt) : undefined);
      setContabilizando(null);
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo contabilizar', kind: 'error' });
    }
  }

  const [items, setItems]   = useState<GastoListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId]   = useState<number | null>(null);
  const [saving, setSaving]         = useState(false);
  const [provList, setProvList]     = useState<Proveedor[]>([]);
  const [categoriasGasto, setCategoriasGasto] = useState<Categoria[]>([]);
  const [inmuebleList, setInmuebleList] = useState<Inmueble[]>([]);

  const [form, setForm] = useState({
    tipo_documento:    'factura',
    proveedor_id:      '',
    numero_documento:  '',
    fecha_documento:   new Date().toISOString().slice(0, 10),
    fecha_vencimiento: '',
    descripcion:       '',
    retencion_pct:     '0',
    cuenta_contable_id: '',
    cuenta_retencion_id: '',
    notas:             '',
    categoria_id:      '',
    inmueble_id:       '',
  });

  type LineaForm = { concepto: string; base: string; iva_pct: string };
  const LINEA_BLANK: LineaForm = { concepto: '', base: '', iva_pct: '21' };
  const [lineas, setLineas] = useState<LineaForm[]>([{ ...LINEA_BLANK }]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await api.listar(activoId)); }
    catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [activoId]);

  useEffect(() => { if (tab === 'gastos') load(); }, [load, tab]);

  function openNew() {
    apiProv.listar().then(setProvList);
    apiConfig.categorias().then(cs => setCategoriasGasto(cs.filter(c => c.tipo === 'gasto'))).catch(() => {});
    apiInmuebles.listar(activoId).then(setInmuebleList).catch(() => {});
    if (activoId && activo?.contabilidad_activa) {
      apiContabilidad.listarPlanCuentas(activoId).then(cs => setCuentasContables(cs.filter(c => c.codigo.length === 8))).catch(() => {});
    } else {
      setCuentasContables([]);
    }
    setEditingId(null);
    setForm({
      tipo_documento: 'factura', proveedor_id: '', numero_documento: '',
      fecha_documento: new Date().toISOString().slice(0, 10), fecha_vencimiento: '',
      descripcion: '', retencion_pct: '0', cuenta_contable_id: '', cuenta_retencion_id: '', notas: '', categoria_id: '',
      inmueble_id: '',
    });
    setLineas([{ ...LINEA_BLANK }]);
    setErrors({});
    setDialogOpen(true);
  }

  // Al elegir proveedor, precarga su cuenta de gasto por defecto (si tiene
  // una configurada para el titular activo) para que la factura se
  // contabilice sin tener que elegirla a mano cada vez.
  async function handleProveedorChange(proveedorId: string) {
    setForm(f => ({ ...f, proveedor_id: proveedorId }));
    if (!proveedorId) return;

    const proveedor = provList.find(p => p.id === Number(proveedorId));
    if (proveedor?.iva_defecto != null) {
      const pct = String(proveedor.iva_defecto / 100);
      setLineas(ls => ls.map(l => ({ ...l, iva_pct: pct })));
    }

    if (!activoId || !activo?.contabilidad_activa) return;
    try {
      const actual = await apiProv.obtenerCuenta(Number(proveedorId), activoId, 'gasto');
      setForm(f => ({ ...f, cuenta_contable_id: actual ? String(actual.cuenta_contable_id) : '' }));
    } catch (e) { console.error(e); }
  }

  async function openEdit(g: GastoListItem) {
    apiProv.listar().then(setProvList);
    apiConfig.categorias().then(cs => setCategoriasGasto(cs.filter(c => c.tipo === 'gasto'))).catch(() => {});
    apiInmuebles.listar(activoId).then(setInmuebleList).catch(() => {});
    setEditingId(g.id);
    setErrors({});
    setDialogOpen(true);
    try {
      const detalle: GastoDetalle = await api.obtener(g.id);
      setForm({
        tipo_documento:    detalle.tipo_documento,
        proveedor_id:      detalle.proveedor_id ? String(detalle.proveedor_id) : '',
        numero_documento:  detalle.numero_documento ?? '',
        fecha_documento:   detalle.fecha_documento ?? '',
        fecha_vencimiento: detalle.fecha_vencimiento ?? '',
        descripcion:       detalle.descripcion ?? '',
        retencion_pct:     detalle.retencion > 0
          ? String(detalle.retencion / (detalle.lineas.reduce((s, l) => s + l.base, 0) || 1) * 100)
          : '0',
        cuenta_contable_id: '',
        cuenta_retencion_id: '',
        notas:             detalle.notas ?? '',
        categoria_id:      detalle.categoria_id != null ? String(detalle.categoria_id) : '',
        inmueble_id:       detalle.inmueble_id != null ? String(detalle.inmueble_id) : '',
      });
      setLineas(
        detalle.lineas.length > 0
          ? detalle.lineas.map(l => ({
              concepto: l.concepto ?? '',
              base:     (l.base / 100).toFixed(2),
              iva_pct:  String(l.tipo_iva / 100),
            }))
          : [{ ...LINEA_BLANK }]
      );
    } catch (err: any) {
      await message(err?.mensaje ?? String(err), { title: 'No se pudo cargar el gasto', kind: 'error' });
      setDialogOpen(false);
    }
  }

  async function handleSave() {
    const e: Record<string, string> = {};
    const hasBase = lineas.some(l => parseFloat(l.base) > 0);
    if (!hasBase) e.lineas = 'Añade al menos una línea con importe';
    if (Object.keys(e).length > 0) { setErrors(e); return; }
    setSaving(true);
    try {
      const lineasInput: GastoLineaInput[] = lineas
        .filter(l => parseFloat(l.base) > 0)
        .map(l => ({
          concepto: l.concepto.trim() || null,
          base:     Math.round(parseFloat(l.base) * 100),
          tipo_iva: Math.round(parseFloat(l.iva_pct) * 100),
        }));
      const retencion = Math.round(
        lineasInput.reduce((s, l) => s + l.base, 0) * parseFloat(form.retencion_pct) / 100
      );
      const input: GastoRegistrarInput = {
        tipo_documento:    form.tipo_documento,
        proveedor_id:      form.proveedor_id ? Number(form.proveedor_id) : null,
        numero_documento:  form.numero_documento || null,
        fecha_documento:   form.fecha_documento || null,
        fecha_vencimiento: form.fecha_vencimiento || null,
        descripcion:       form.descripcion || null,
        titular_id:        activoId!,
        lineas:            lineasInput,
        retencion,
        cuenta_contable_id: form.cuenta_contable_id ? Number(form.cuenta_contable_id) : null,
        cuenta_retencion_id: form.cuenta_retencion_id ? Number(form.cuenta_retencion_id) : null,
        notas:             form.notas || null,
        categoria_id:      form.categoria_id ? Number(form.categoria_id) : null,
        inmueble_id:       form.inmueble_id ? Number(form.inmueble_id) : null,
      };
      if (editingId !== null) {
        await api.actualizar(editingId, input);
      } else {
        await api.registrar(input);
      }
      setDialogOpen(false);
      await load();
    } catch (err: any) {
      await message(err?.mensaje ?? String(err), { title: editingId ? 'Error al actualizar' : 'Error al registrar', kind: 'error' });
    } finally { setSaving(false); }
  }

  // ── Documentos adjuntos ────────────────────────────────────
  const [docsGasto, setDocsGasto]       = useState<GastoListItem | null>(null);
  const [docsDialogOpen, setDocsDialog] = useState(false);
  const [docs, setDocs]                 = useState<DocItem[]>([]);
  const [docsLoading, setDocsLoading]   = useState(false);

  async function openDocsDialog(g: GastoListItem) {
    setDocsGasto(g); setDocs([]); setDocsDialog(true); setDocsLoading(true);
    try { setDocs(await apiDocs.listar_entidad('gasto', g.id)); }
    catch (e) { console.error(e); }
    finally { setDocsLoading(false); }
  }

  async function handleAdjuntar() {
    const selected = await openFileDialog({
      title: 'Seleccionar factura o documento',
      filters: [{ name: 'Documentos', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'tif', 'tiff'] }],
    });
    if (!selected || typeof selected !== 'string') return;
    const name = selected.replace(/\\/g, '/').split('/').pop() ?? 'documento';
    try {
      const doc = await apiDocs.adjuntar('gasto', docsGasto!.id, selected, 'factura_proveedor', name, null, null);
      setDocs(ds => [doc, ...ds]);
    } catch (err: any) {
      await message(err?.mensaje ?? String(err), { title: 'Error al adjuntar', kind: 'error' });
    }
  }

  async function handleAbrirDoc(d: DocItem) {
    try { await apiDocs.abrir(d.documento_id); }
    catch (err: any) { await message(err?.mensaje ?? String(err), { title: 'No se pudo abrir', kind: 'error' }); }
  }

  async function handleEliminarDoc(d: DocItem) {
    const ok = await confirm(`¿Eliminar "${d.nombre}"? El archivo también se borrará del disco.`, { title: 'Eliminar documento', kind: 'warning' });
    if (!ok) return;
    try {
      await apiDocs.eliminar(d.documento_id);
      setDocs(ds => ds.filter(x => x.documento_id !== d.documento_id));
    } catch (err: any) { await message(err?.mensaje ?? String(err), { title: 'Error al eliminar', kind: 'error' }); }
  }

  const filtered = items.filter(i => {
    const q = search.toLowerCase();
    return !q ||
      i.codigo.toLowerCase().includes(q) ||
      (i.descripcion ?? '').toLowerCase().includes(q) ||
      (i.numero_documento ?? '').toLowerCase().includes(q);
  });
  const { sorted, sortField, sortDir, onSort } = useSort(filtered);

  const totalRegistrado = filtered
    .filter(i => i.estado === 'registrado')
    .reduce((s, i) => s + i.total, 0);

  // Cálculos en tiempo real para el preview del formulario
  const basePrev  = lineas.reduce((s, l) => s + (parseFloat(l.base) || 0), 0);
  const ivaPrev   = lineas.reduce((s, l) => s + (parseFloat(l.base) || 0) * (parseFloat(l.iva_pct) || 0) / 100, 0);
  const retPctNum = parseFloat(form.retencion_pct) || 0;
  const retenPrev = basePrev * retPctNum / 100;
  const totalPrev = basePrev + ivaPrev - retenPrev;

  return (
    <>
      <PageHeader
        title="Gastos"
        subtitle={tab === 'gastos'
          ? (loading ? '' : `${items.length} gasto${items.length !== 1 ? 's' : ''}${totalRegistrado > 0 ? ` · ${eur(totalRegistrado)} total` : ''}`)
          : 'Gastos recurrentes con revisión y confirmación manual'}
        actions={tab === 'gastos'
          ? <Button size="sm" variant="primary" onClick={openNew} disabled={activoId === null} title={activoId === null ? 'Selecciona un titular para registrar gastos' : undefined}><Plus size={15} /> Registrar gasto</Button>
          : undefined}
      />

      <div className="flex items-center gap-6 border-b border-[#30363d] text-[15px]" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
        <button onClick={() => setTab('gastos')}
          className={`py-3 border-b-2 transition-colors ${tab === 'gastos' ? 'border-[#58a6ff] text-[#58a6ff]' : 'border-transparent text-[#8b949e] hover:text-[#e6edf3]'}`}>
          Gastos reales
        </button>
        <button onClick={() => setTab('previsiones')}
          className={`py-3 border-b-2 transition-colors ${tab === 'previsiones' ? 'border-[#58a6ff] text-[#58a6ff]' : 'border-transparent text-[#8b949e] hover:text-[#e6edf3]'}`}>
          Previsiones recurrentes
        </button>
      </div>

      {tab === 'gastos' ? (
        <>
          <div className="border-b border-[#30363d] py-2.5" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
            <div className="flex items-center h-9 w-72 rounded-md border border-[#30363d] bg-[#0d1117] focus-within:border-[#58a6ff]" style={{ paddingLeft: '10px', paddingRight: '10px' }}>
              <Search size={15} className="text-[#484f58] shrink-0" style={{ marginRight: '8px' }} />
              <input type="text" placeholder="Buscar por descripción, número…" value={search} onChange={e => setSearch(e.target.value)} autoComplete="off"
                className="flex-1 min-w-0 bg-transparent text-[15px] text-[#e6edf3] placeholder:text-[#484f58] outline-none" />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center py-20 text-[#484f58] text-[16px]">Cargando…</div>
            ) : filtered.length === 0 ? (
              <EmptyState hasItems={items.length > 0} onNew={openNew} />
            ) : (
              <table className="w-full text-[16px]">
                <thead>
                  <tr className="border-b border-[#30363d] text-left">
                    {(['Código','Tipo','Fecha','Descripción','Base','IVA','Total','Pendiente','Estado',''] as const).map((h, i) => {
                      const keys = ['codigo','tipo_documento','fecha_documento','descripcion','base','cuota_iva','total','pendiente','estado',null];
                      return <SortTh key={h+i} label={h} sortKey={keys[i]} current={sortField} dir={sortDir} onSort={onSort}
                        className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]"
                        style={i === 0 ? { paddingLeft: '32px' } : undefined}
                      />;
                    })}
                  </tr>
                </thead>
                <tbody>
                  {sorted.map(g => (
                    <tr key={g.id} className="border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                      <td className="px-8 py-3" style={{ paddingLeft: '32px' }}><span className="font-mono text-[15px] text-[#8b949e]">{g.codigo}</span></td>
                      <td className="px-8 py-3"><Badge variant="muted">{TIPO_LABEL[g.tipo_documento] ?? g.tipo_documento}</Badge></td>
                      <td className="px-8 py-3 text-[#8b949e]">{fDate(g.fecha_documento)}</td>
                      <td className="px-8 py-3 max-w-[200px]">
                        {g.numero_documento && <p className="font-mono text-[14px] text-[#484f58]">{g.numero_documento}</p>}
                        <p className="text-[#e6edf3] truncate">{g.descripcion ?? '—'}</p>
                        {g.categoria_nombre && <p className="text-[13px] text-[#58a6ff] truncate">{g.categoria_nombre}</p>}
                      </td>
                      <td className="px-8 py-3 tabular-nums text-[#8b949e]">{eur(g.base)}</td>
                      <td className="px-8 py-3 tabular-nums text-[#8b949e]">{eur(g.cuota_iva)}</td>
                      <td className="px-8 py-3 tabular-nums font-medium text-[#e6edf3]">{eur(g.total)}</td>
                      <td className="px-8 py-3 tabular-nums">
                        {g.pendiente > 0
                          ? <span className="text-[#d29922] font-medium">{eur(g.pendiente)}</span>
                          : <span className="text-[#3fb950]">—</span>
                        }
                      </td>
                      <td className="px-8 py-3">
                        <Badge variant={ESTADO_VARIANT[g.estado] ?? 'muted'}>{g.estado}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button onClick={e => { e.stopPropagation(); openEdit(g); }}
                            title="Editar gasto"
                            className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#58a6ff]/10 hover:text-[#58a6ff]">
                            <Pencil size={14} />
                          </button>
                          <button onClick={e => { e.stopPropagation(); openDocsDialog(g); }}
                            title="Documentos adjuntos"
                            className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#58a6ff]/10 hover:text-[#58a6ff]">
                            <Paperclip size={15} />
                          </button>
                          {activo?.contabilidad_activa && !g.contabilizado && (
                            <button onClick={e => { e.stopPropagation(); handleContabilizar(g); }}
                              title="Contabilizar factura"
                              className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#3fb950]/10 hover:text-[#3fb950]">
                              <BookOpen size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogContent title={editingId ? 'Editar gasto' : 'Registrar gasto'} description="Factura o recibo de un proveedor" className="max-w-2xl">
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-4">
                  <Select label="Tipo de documento" value={form.tipo_documento} onChange={e => setForm(f => ({ ...f, tipo_documento: e.target.value }))}>
                    <SelectOption value="factura">Factura</SelectOption>
                    <SelectOption value="factura_simplificada">Factura simplificada</SelectOption>
                    <SelectOption value="recibo">Recibo</SelectOption>
                    <SelectOption value="tributo">Tributo / tasa</SelectOption>
                    <SelectOption value="otro">Otro</SelectOption>
                  </Select>
                  <Input label="Número de documento" value={form.numero_documento}
                    onChange={e => setForm(f => ({ ...f, numero_documento: e.target.value }))}
                    placeholder="A/2024-001" className="font-mono" />
                </div>

                <Select label="Proveedor (opcional)" value={form.proveedor_id}
                  onChange={e => handleProveedorChange(e.target.value)}>
                  <option value="">— Sin proveedor —</option>
                  {provList.map(p => (
                    <SelectOption key={p.id} value={String(p.id)}>{p.nombre}</SelectOption>
                  ))}
                </Select>

                <Select label="Categoría" value={form.categoria_id}
                  onChange={e => setForm(f => ({ ...f, categoria_id: e.target.value }))}>
                  <option value="">— Sin categorizar —</option>
                  {categoriasGasto.map(c => (
                    <SelectOption key={c.id} value={String(c.id)}>{c.nombre}</SelectOption>
                  ))}
                </Select>

                <Select label="Inmueble" value={form.inmueble_id}
                  onChange={e => setForm(f => ({ ...f, inmueble_id: e.target.value }))}>
                  <option value="">— Sin inmueble —</option>
                  {inmuebleList.map(i => (
                    <SelectOption key={i.id} value={String(i.id)}>
                      {i.codigo}{i.direccion ? ` · ${i.direccion}` : ''}
                    </SelectOption>
                  ))}
                </Select>

                <Input label="Descripción" value={form.descripcion}
                  onChange={e => setForm(f => ({ ...f, descripcion: e.target.value }))}
                  placeholder="Fontanería — revisión tuberías…" />

                <div className="grid grid-cols-2 gap-4">
                  <Input label="Fecha del documento" type="date" value={form.fecha_documento}
                    onChange={e => setForm(f => ({ ...f, fecha_documento: e.target.value }))} />
                  <Input label="Fecha de vencimiento" type="date" value={form.fecha_vencimiento}
                    onChange={e => setForm(f => ({ ...f, fecha_vencimiento: e.target.value }))} />
                </div>

                {/* ── Editor de líneas ── */}
                <div>
                  <div className="grid gap-2 mb-1 px-1" style={{ gridTemplateColumns: '1fr 110px 88px 80px 32px' }}>
                    {['Concepto / descripción', 'Base neta (€)', 'IVA', 'Cuota', ''].map(h => (
                      <span key={h} className="text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">{h}</span>
                    ))}
                  </div>
                  {lineas.map((l, i) => {
                    const baseN  = parseFloat(l.base) || 0;
                    const cuotaN = baseN * (parseFloat(l.iva_pct) || 0) / 100;
                    const inputCls = 'w-full h-9 rounded border border-[#30363d] bg-[#0d1117] px-2.5 text-[15px] text-[#e6edf3] placeholder:text-[#484f58] outline-none focus:border-[#58a6ff]';
                    return (
                      <div key={i} className="grid gap-2 mb-2 items-center" style={{ gridTemplateColumns: '1fr 110px 88px 80px 32px' }}>
                        <input className={inputCls} placeholder="Descripción de la línea"
                          value={l.concepto} onChange={e => setLineas(ls => ls.map((x, j) => j === i ? { ...x, concepto: e.target.value } : x))} />
                        <input className={`${inputCls} text-right tabular-nums`} type="number" min="0" step="0.01" placeholder="0,00"
                          value={l.base} onChange={e => setLineas(ls => ls.map((x, j) => j === i ? { ...x, base: e.target.value } : x))} />
                        <select className={`${inputCls} cursor-pointer`}
                          value={l.iva_pct} onChange={e => setLineas(ls => ls.map((x, j) => j === i ? { ...x, iva_pct: e.target.value } : x))}>
                          <option value="0">0 %</option>
                          <option value="4">4 %</option>
                          <option value="10">10 %</option>
                          <option value="21">21 %</option>
                        </select>
                        <span className="text-right text-[15px] text-[#8b949e] tabular-nums pr-1">
                          {cuotaN > 0 ? eur(Math.round(cuotaN * 100)) : '—'}
                        </span>
                        <button onClick={() => setLineas(ls => ls.filter((_, j) => j !== i))}
                          disabled={lineas.length === 1}
                          className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149] disabled:opacity-30 disabled:cursor-not-allowed">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                  {errors.lineas && <p className="text-[13px] text-[#f85149] mt-1">{errors.lineas}</p>}
                  <button onClick={() => setLineas(ls => [...ls, { ...LINEA_BLANK }])}
                    className="flex items-center gap-1.5 mt-1 text-[14px] text-[#58a6ff] hover:text-[#79c0ff]">
                    <Plus size={13} /> Añadir línea
                  </button>
                </div>

                {/* ── Retención + totales ── */}
                <div className="flex items-end gap-4">
                  <div style={{ width: '110px' }}>
                    <Input label="Retención (%)" type="number" min="0" max="100" step="1"
                      value={form.retencion_pct}
                      onChange={e => setForm(f => ({ ...f, retencion_pct: e.target.value }))} />
                  </div>
                  {basePrev > 0 && (
                    <div className="flex-1 flex items-center justify-between rounded-md bg-[#161b22] border border-[#30363d] text-[15px]" style={{ padding: '10px 12px' }}>
                      <span className="text-[#484f58]">
                        {eur(Math.round(basePrev * 100))} base
                        {ivaPrev > 0 && ` + ${eur(Math.round(ivaPrev * 100))} IVA`}
                        {retenPrev > 0 && ` − ${eur(Math.round(retenPrev * 100))} ret.`}
                      </span>
                      <span className="font-medium text-[#e6edf3]">= {eur(Math.round(totalPrev * 100))}</span>
                    </div>
                  )}
                </div>

                {editingId === null && cuentasContables.length > 0 && (
                  <Select label="Cuenta de gasto (para contabilizar esta factura)" value={form.cuenta_contable_id}
                    onChange={e => setForm(f => ({ ...f, cuenta_contable_id: e.target.value }))}>
                    <SelectOption value="">Sin indicar — se registrará sin contabilizar</SelectOption>
                    {cuentasContables.map(c => (
                      <SelectOption key={c.id} value={String(c.id)}>{c.codigo} — {c.nombre}</SelectOption>
                    ))}
                  </Select>
                )}

                {editingId === null && retPctNum > 0 && cuentasContables.length > 0 && (
                  <Select
                    label="Cuenta de retención (opcional — si no se indica, se resuelve sola por el rol fiscal)"
                    value={form.cuenta_retencion_id}
                    onChange={e => setForm(f => ({ ...f, cuenta_retencion_id: e.target.value }))}
                  >
                    <SelectOption value="">Automática</SelectOption>
                    {cuentasContables.map(c => (
                      <SelectOption key={c.id} value={String(c.id)}>{c.codigo} — {c.nombre}</SelectOption>
                    ))}
                  </Select>
                )}

                <Textarea label="Notas" value={form.notas} onChange={e => setForm(f => ({ ...f, notas: e.target.value }))} rows={2} />
              </div>
              <DialogFooter>
                <DialogClose asChild><Button size="sm" variant="secondary">Cancelar</Button></DialogClose>
                <Button size="sm" variant="primary" onClick={handleSave} disabled={saving}>
                  {saving ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Registrar gasto'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* ── Diálogo documentos adjuntos ── */}
          <Dialog open={docsDialogOpen} onOpenChange={setDocsDialog}>
            <DialogContent title={`Documentos — ${docsGasto?.codigo ?? ''}`} description="Facturas y documentos adjuntos a este gasto" className="max-w-lg">
              <div className="flex flex-col gap-2">
                {docsLoading ? (
                  <p className="text-center text-[#484f58] py-8">Cargando…</p>
                ) : docs.length === 0 ? (
                  <p className="text-center text-[#484f58] py-8 text-[15px]">Sin documentos adjuntos</p>
                ) : docs.map(d => (
                  <div key={d.documento_id} className="flex items-center gap-3 rounded-md border border-[#30363d] bg-[#161b22] px-3 py-2.5">
                    <FileText size={17} className="text-[#58a6ff] shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-[15px] text-[#e6edf3] truncate">{d.nombre}</p>
                      {d.fecha_documento && <p className="text-[13px] text-[#484f58]">{fDate(d.fecha_documento)}</p>}
                    </div>
                    <button onClick={() => handleAbrirDoc(d)} title="Abrir"
                      className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#58a6ff]/10 hover:text-[#58a6ff]">
                      <ExternalLink size={14} />
                    </button>
                    <button onClick={() => handleEliminarDoc(d)} title="Eliminar"
                      className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
              <DialogFooter>
                <Button size="sm" variant="secondary" onClick={handleAdjuntar}>
                  <Paperclip size={14} /> Adjuntar PDF
                </Button>
                <DialogClose asChild><Button size="sm" variant="primary">Cerrar</Button></DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* ── Diálogo: pedir cuenta de gasto al contabilizar ── */}
          <Dialog open={!!contabilizando} onOpenChange={o => { if (!o) setContabilizando(null); }}>
            <DialogContent
              title="Contabilizar factura"
              description={contabilizando ? `${contabilizando.codigo} — este proveedor no tiene cuenta de gasto configurada` : undefined}
              className="max-w-sm"
            >
              <Select label="Cuenta de gasto" value={cuentaPrompt} onChange={e => setCuentaPrompt(e.target.value)}>
                <SelectOption value="">— Selecciona —</SelectOption>
                {cuentasContables.map(c => (
                  <SelectOption key={c.id} value={String(c.id)}>{c.codigo} — {c.nombre}</SelectOption>
                ))}
              </Select>
              <Select
                label="Cuenta de retención (solo si esta factura tiene retención; si no se indica, se resuelve sola)"
                value={cuentaRetencionPrompt}
                onChange={e => setCuentaRetencionPrompt(e.target.value)}
              >
                <SelectOption value="">Automática</SelectOption>
                {cuentasContables.map(c => (
                  <SelectOption key={c.id} value={String(c.id)}>{c.codigo} — {c.nombre}</SelectOption>
                ))}
              </Select>
              <DialogFooter>
                <DialogClose asChild><Button size="sm" variant="secondary">Cancelar</Button></DialogClose>
                <Button size="sm" variant="primary" onClick={handleConfirmarContabilizar} disabled={!cuentaPrompt}>
                  Contabilizar
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      ) : (
        <PrevisionesPanel />
      )}
    </>
  );
}

// ── Panel de previsiones recurrentes ──────────────────────────

function PrevisionesPanel() {
  const { activoId } = useTitular();
  const [previsionesRaw, setPrevisiones] = useState<PrevisionListItem[]>([]);
  const { sorted: previsiones, sortField: sfPrev, sortDir: sdPrev, onSort: osPrev } = useSort(previsionesRaw);
  const [ocurrencias, setOcurrencias] = useState<OcurrenciaPendiente[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [provList, setProvList] = useState<Proveedor[]>([]);
  const [categoriasGasto, setCategoriasGasto] = useState<Categoria[]>([]);

  const FORM_BLANK = {
    descripcion:      '',
    proveedor_id:     '',
    categoria_id:     '',
    importe_euros:    '',
    fijo_o_variable:  'fijo',
    periodicidad:     'mensual',
    fecha_inicio:     new Date().toISOString().slice(0, 10),
    fecha_fin:        '',
    notas:            '',
  };
  const [form, setForm] = useState(FORM_BLANK);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, o] = await Promise.all([apiPrev.listar(), apiPrev.ocurrencias_pendientes()]);
      setPrevisiones(p);
      setOcurrencias(o);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  function openNew() {
    apiProv.listar().then(setProvList);
    apiConfig.categorias().then(cs => setCategoriasGasto(cs.filter(c => c.tipo === 'gasto'))).catch(() => {});
    setEditingId(null);
    setForm({ ...FORM_BLANK, fecha_inicio: new Date().toISOString().slice(0, 10) });
    setDialogOpen(true);
  }

  function openEdit(p: PrevisionListItem) {
    apiProv.listar().then(setProvList);
    apiConfig.categorias().then(cs => setCategoriasGasto(cs.filter(c => c.tipo === 'gasto'))).catch(() => {});
    setEditingId(p.id);
    setForm({
      descripcion:     p.descripcion,
      proveedor_id:    p.proveedor_id != null ? String(p.proveedor_id) : '',
      categoria_id:    p.categoria_id != null ? String(p.categoria_id) : '',
      importe_euros:   (p.importe_estimado / 100).toFixed(2),
      fijo_o_variable: p.fijo_o_variable,
      periodicidad:    p.periodicidad,
      fecha_inicio:    p.fecha_inicio,
      fecha_fin:       p.fecha_fin ?? '',
      notas:           p.notas ?? '',
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!form.descripcion.trim() || !form.importe_euros || Number(form.importe_euros) <= 0) return;
    setSaving(true);
    try {
      const base = {
        descripcion:      form.descripcion.trim(),
        proveedor_id:     form.proveedor_id ? Number(form.proveedor_id) : null,
        categoria_id:     form.categoria_id ? Number(form.categoria_id) : null,
        importe_estimado: Math.round(parseFloat(form.importe_euros) * 100),
        fijo_o_variable:  form.fijo_o_variable,
        periodicidad:     form.periodicidad,
        fecha_inicio:     form.fecha_inicio,
        fecha_fin:        form.fecha_fin || null,
        notas:            form.notas || null,
      };
      if (editingId !== null) {
        await apiPrev.editar(editingId, base as PrevisionEdicion);
      } else {
        await apiPrev.crear(base as PrevisionInput);
      }
      setDialogOpen(false);
      await load();
    } catch (err: any) {
      await message(err?.mensaje ?? String(err), { title: editingId !== null ? 'No se pudo guardar' : 'No se pudo crear', kind: 'error' });
    } finally { setSaving(false); }
  }

  async function handleConfirmar(o: OcurrenciaPendiente) {
    if (!activoId) {
      await message('Selecciona un titular activo para confirmar esta previsión.', { title: 'Falta titular', kind: 'warning' });
      return;
    }
    const ok = await confirm(`¿Confirmar "${o.descripcion}" por ${eur(o.importe_estimado)}? Se creará un gasto real.`, { title: 'Confirmar previsión', kind: 'info' });
    if (!ok) return;
    try { await apiPrev.confirmar_ocurrencia(o.id, activoId); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo confirmar', kind: 'error' }); }
  }

  async function handleDescartar(o: OcurrenciaPendiente) {
    const ok = await confirm(`¿Descartar esta ocurrencia de "${o.descripcion}"? No se creará ningún gasto.`, { title: 'Descartar', kind: 'warning' });
    if (!ok) return;
    try { await apiPrev.descartar_ocurrencia(o.id); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo descartar', kind: 'error' }); }
  }

  async function handlePosponer(o: OcurrenciaPendiente) {
    const sugerida = new Date(o.fecha_prevista);
    sugerida.setDate(sugerida.getDate() + 30);
    const fechaNueva = sugerida.toISOString().slice(0, 10);
    const ok = await confirm(`¿Posponer "${o.descripcion}" al ${fechaNueva}?`, { title: 'Posponer', kind: 'info' });
    if (!ok) return;
    try { await apiPrev.posponer_ocurrencia(o.id, fechaNueva); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo posponer', kind: 'error' }); }
  }

  async function handleEstado(p: PrevisionListItem, estado: string) {
    try { await apiPrev.actualizar(p.id, { estado }); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo actualizar', kind: 'error' }); }
  }

  if (loading) {
    return <div className="flex items-center justify-center py-20 text-[#484f58] text-[16px]">Cargando…</div>;
  }

  return (
    <div className="flex-1 overflow-y-auto">
      {ocurrencias.length > 0 && (
        <section>
          <h3 className="py-2.5 text-[13px] font-semibold uppercase tracking-widest text-[#d29922] border-b border-[#21262d] flex items-center gap-2" style={{ paddingLeft: '32px' }}>
            <Clock size={14} /> Avisos pendientes de revisión ({ocurrencias.length})
          </h3>
          <div className="flex flex-col divide-y divide-[#21262d]">
            {ocurrencias.map(o => (
              <div key={o.id} className="flex items-center justify-between py-3" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
                <div>
                  <p className="text-[#e6edf3] font-medium">{o.descripcion}</p>
                  <p className="text-[14px] text-[#8b949e]">
                    Previsto {fDate(o.fecha_prevista)}
                    {o.inmueble_codigo && ` · ${o.inmueble_codigo}`}
                    {o.proveedor_nombre && ` · ${o.proveedor_nombre}`}
                    {' · '}{eur(o.importe_estimado)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button onClick={() => handleConfirmar(o)} title="Confirmar y crear gasto" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#3fb950]/10 hover:text-[#3fb950]">
                    <CheckCircle2 size={16} />
                  </button>
                  <button onClick={() => handlePosponer(o)} title="Posponer 30 días" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#d29922]/10 hover:text-[#d29922]">
                    <CalendarClock size={16} />
                  </button>
                  <button onClick={() => handleDescartar(o)} title="Descartar" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                    <XCircle size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="flex items-center justify-between py-2.5 border-b border-[#21262d]" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
          <h3 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Previsiones ({previsiones.length})</h3>
          <Button size="sm" variant="primary" onClick={openNew} disabled={activoId === null}><Plus size={15} /> Nueva previsión</Button>
        </div>
        {previsiones.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <CalendarClock size={32} className="text-[#484f58]" strokeWidth={1.5} />
            <p className="text-[16px] font-medium text-[#8b949e]">Sin previsiones todavía</p>
            <p className="text-[15px] text-[#484f58]">Crea gastos recurrentes como seguros, IBI o comunidad</p>
          </div>
        ) : (
          <table className="w-full text-[16px]">
            <thead>
              <tr className="text-left">
                {(['Código','Descripción','Importe estimado','Periodicidad','Próximo aviso','Estado',''] as const).map((h, i) => {
                  const keys = ['codigo','descripcion','importe_centimos','periodicidad','proximo_aviso','estado',null];
                  return <SortTh key={h||'actions'} label={h} sortKey={keys[i]} current={sfPrev} dir={sdPrev} onSort={osPrev}
                    className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]"
                    style={i === 0 ? { paddingLeft: '32px' } : undefined}
                  />;
                })}
              </tr>
            </thead>
            <tbody>
              {previsiones.map(p => (
                <tr key={p.id} className="group border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                  <td className="px-8 py-3" style={{ paddingLeft: '32px' }}><span className="font-mono text-[15px] text-[#8b949e]">{p.codigo}</span></td>
                  <td className="px-8 py-3">
                    <p className="text-[#e6edf3]">{p.descripcion}</p>
                    {(p.proveedor_nombre || p.inmueble_codigo) && (
                      <p className="text-[14px] text-[#484f58]">{[p.inmueble_codigo, p.proveedor_nombre].filter(Boolean).join(' · ')}</p>
                    )}
                    {p.categoria_nombre && <p className="text-[13px] text-[#58a6ff]">{p.categoria_nombre}</p>}
                  </td>
                  <td className="px-8 py-3 tabular-nums text-[#e6edf3]">{eur(p.importe_estimado)}</td>
                  <td className="px-8 py-3"><Badge variant="muted">{PERIODICIDAD_LABEL[p.periodicidad] ?? p.periodicidad}</Badge></td>
                  <td className="px-8 py-3 text-[#8b949e]">{p.proxima_ocurrencia ?? '—'}</td>
                  <td className="px-8 py-3">
                    <Badge variant={p.estado === 'activa' ? 'ok' : p.estado === 'pausada' ? 'warn' : 'muted'}>{p.estado}</Badge>
                  </td>
                  <td className="px-8 py-3">
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => openEdit(p)} title="Editar previsión" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#58a6ff]/10 hover:text-[#58a6ff]"><Pencil size={15} /></button>
                      {p.estado === 'activa' && (
                        <button onClick={() => handleEstado(p, 'pausada')} title="Pausar" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]"><Pause size={15} /></button>
                      )}
                      {p.estado === 'pausada' && (
                        <button onClick={() => handleEstado(p, 'activa')} title="Reanudar" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#3fb950]/10 hover:text-[#3fb950]"><Play size={15} /></button>
                      )}
                      {p.estado !== 'finalizada' && (
                        <button onClick={() => handleEstado(p, 'finalizada')} title="Finalizar" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]"><Flag size={15} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          title={editingId !== null ? 'Editar previsión' : 'Nueva previsión'}
          description="Gasto recurrente que generará avisos para revisar y confirmar"
          className="max-w-xl"
        >
          <div className="flex flex-col gap-4">
            <Input label="Descripción" required value={form.descripcion}
              onChange={e => setForm(f => ({ ...f, descripcion: e.target.value }))}
              placeholder="Seguro de hogar, IBI, comunidad…" />
            <div className="grid grid-cols-2 gap-4">
              <Select label="Proveedor (opcional)" value={form.proveedor_id}
                onChange={e => setForm(f => ({ ...f, proveedor_id: e.target.value }))}>
                <option value="">— Sin proveedor —</option>
                {provList.map(p => (
                  <SelectOption key={p.id} value={String(p.id)}>{p.nombre}</SelectOption>
                ))}
              </Select>
              <Select label="Categoría" value={form.categoria_id}
                onChange={e => setForm(f => ({ ...f, categoria_id: e.target.value }))}>
                <option value="">— Sin categorizar —</option>
                {categoriasGasto.map(c => (
                  <SelectOption key={c.id} value={String(c.id)}>{c.nombre}</SelectOption>
                ))}
              </Select>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <MoneyInput label="Importe estimado (€)" required value={form.importe_euros}
                onChange={v => setForm(f => ({ ...f, importe_euros: v }))} placeholder="0,00" />
              <Select label="Periodicidad" value={form.periodicidad} onChange={e => setForm(f => ({ ...f, periodicidad: e.target.value }))}>
                <SelectOption value="mensual">Mensual</SelectOption>
                <SelectOption value="trimestral">Trimestral</SelectOption>
                <SelectOption value="semestral">Semestral</SelectOption>
                <SelectOption value="anual">Anual</SelectOption>
                <SelectOption value="puntual">Puntual (una vez)</SelectOption>
              </Select>
              <Select label="Tipo" value={form.fijo_o_variable} onChange={e => setForm(f => ({ ...f, fijo_o_variable: e.target.value }))}>
                <SelectOption value="fijo">Importe fijo</SelectOption>
                <SelectOption value="variable">Variable</SelectOption>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Input label="Primera fecha prevista" required type="date" value={form.fecha_inicio}
                onChange={e => setForm(f => ({ ...f, fecha_inicio: e.target.value }))} />
              <Input label="Fecha fin (opcional)" type="date" value={form.fecha_fin}
                onChange={e => setForm(f => ({ ...f, fecha_fin: e.target.value }))} />
            </div>
            <Textarea label="Notas" value={form.notas} onChange={e => setForm(f => ({ ...f, notas: e.target.value }))} rows={2} />
          </div>
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">Cancelar</Button></DialogClose>
            <Button size="sm" variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Guardando…' : editingId !== null ? 'Guardar cambios' : 'Crear previsión'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EmptyState({ hasItems, onNew }: { hasItems: boolean; onNew: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <ArrowUpCircle size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[16px] font-medium text-[#8b949e]">{hasItems ? 'Sin resultados' : 'Sin gastos todavía'}</p>
        <p className="text-[15px] text-[#484f58] mt-1">{hasItems ? 'Prueba a cambiar la búsqueda' : 'Registra las facturas y recibos de tus proveedores'}</p>
      </div>
      {!hasItems && <Button size="sm" variant="primary" onClick={onNew}><Plus size={15} /> Registrar gasto</Button>}
    </div>
  );
}
