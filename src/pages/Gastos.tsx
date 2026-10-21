import { useEffect, useState, useCallback } from 'react';
import {
  Plus, ArrowUpCircle, Search, CalendarClock, CheckCircle2, Clock, XCircle, Pause, Play, Flag,
} from 'lucide-react';
import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Badge }       from '@/components/ui/badge';
import { Input, Textarea, MoneyInput } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { confirm, message } from '@/components/ui/confirm-dialog';
import {
  gastos as api, proveedores as apiProv, previsiones as apiPrev,
  type GastoRegistrarInput, type GastoListItem,
  type PrevisionListItem, type PrevisionInput, type OcurrenciaPendiente,
} from '@/api';
import type { Proveedor } from '@/types';
import { useTitular } from '@/context/TitularContext';
import { eur } from '@/lib/utils';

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
  const { activoId } = useTitular();
  const [tab, setTab] = useState<'gastos' | 'previsiones'>('gastos');

  const [items, setItems]   = useState<GastoListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving]         = useState(false);
  const [provList, setProvList]     = useState<Proveedor[]>([]);

  const [form, setForm] = useState({
    tipo_documento:   'factura',
    proveedor_id:     '',
    numero_documento: '',
    fecha_documento:  new Date().toISOString().slice(0, 10),
    fecha_vencimiento:'',
    descripcion:      '',
    base_euros:       '',
    iva_pct:          '21',
    retencion_pct:    '0',
    notas:            '',
  });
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
    setForm({
      tipo_documento: 'factura', proveedor_id: '', numero_documento: '',
      fecha_documento: new Date().toISOString().slice(0, 10), fecha_vencimiento: '',
      descripcion: '', base_euros: '', iva_pct: '21', retencion_pct: '0', notas: '',
    });
    setErrors({});
    setDialogOpen(true);
  }

  async function handleSave() {
    const e: Record<string, string> = {};
    if (!form.base_euros || Number(form.base_euros) <= 0) e.base_euros = 'La base debe ser mayor que 0';
    if (Object.keys(e).length > 0) { setErrors(e); return; }
    setSaving(true);
    try {
      const base      = Math.round(parseFloat(form.base_euros) * 100);
      const ivaPct    = parseFloat(form.iva_pct) / 100;
      const retPct    = parseFloat(form.retencion_pct) / 100;
      const cuota_iva = Math.round(base * ivaPct);
      const retencion = Math.round(base * retPct);

      const input: GastoRegistrarInput = {
        tipo_documento:    form.tipo_documento,
        proveedor_id:      form.proveedor_id ? Number(form.proveedor_id) : null,
        numero_documento:  form.numero_documento || null,
        fecha_documento:   form.fecha_documento || null,
        fecha_vencimiento: form.fecha_vencimiento || null,
        descripcion:       form.descripcion || null,
        titular_id:        activoId!,
        base,
        cuota_iva,
        retencion,
        notas:             form.notas || null,
      };
      await api.registrar(input);
      setDialogOpen(false);
      await load();
    } catch (err) { console.error(err); }
    finally { setSaving(false); }
  }

  const filtered = items.filter(i => {
    const q = search.toLowerCase();
    return !q ||
      i.codigo.toLowerCase().includes(q) ||
      (i.descripcion ?? '').toLowerCase().includes(q) ||
      (i.numero_documento ?? '').toLowerCase().includes(q);
  });

  const totalRegistrado = filtered
    .filter(i => i.estado === 'registrado')
    .reduce((s, i) => s + i.total, 0);

  // Calcula los importes para el preview del formulario
  const basePreview     = parseFloat(form.base_euros) || 0;
  const ivaPctNum       = parseFloat(form.iva_pct) || 0;
  const retPctNum       = parseFloat(form.retencion_pct) || 0;
  const cuotaPreview    = basePreview * ivaPctNum / 100;
  const retenPreview    = basePreview * retPctNum / 100;
  const totalPreview    = basePreview + cuotaPreview - retenPreview;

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

      <div className="flex items-center gap-1.5 border-b border-[#30363d] py-2.5 text-[15px]" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
        <button onClick={() => setTab('gastos')}
          className={`px-2.5 py-1.5 rounded transition-colors ${tab === 'gastos' ? 'bg-[#1f6feb]/20 text-[#58a6ff]' : 'text-[#8b949e] hover:text-[#e6edf3]'}`}>
          Gastos reales
        </button>
        <button onClick={() => setTab('previsiones')}
          className={`px-2.5 py-1.5 rounded transition-colors ${tab === 'previsiones' ? 'bg-[#1f6feb]/20 text-[#58a6ff]' : 'text-[#8b949e] hover:text-[#e6edf3]'}`}>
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
                    {['Código','Tipo','Fecha','Descripción','Base','IVA','Total','Pendiente','Estado'].map((h, i) => (
                      <th key={h} className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]" style={i === 0 ? { paddingLeft: '32px' } : undefined}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(g => (
                    <tr key={g.id} className="border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                      <td className="px-8 py-3" style={{ paddingLeft: '32px' }}><span className="font-mono text-[15px] text-[#8b949e]">{g.codigo}</span></td>
                      <td className="px-8 py-3"><Badge variant="muted">{TIPO_LABEL[g.tipo_documento] ?? g.tipo_documento}</Badge></td>
                      <td className="px-8 py-3 text-[#8b949e]">{g.fecha_documento ?? '—'}</td>
                      <td className="px-8 py-3 max-w-[200px]">
                        {g.numero_documento && <p className="font-mono text-[14px] text-[#484f58]">{g.numero_documento}</p>}
                        <p className="text-[#e6edf3] truncate">{g.descripcion ?? '—'}</p>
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
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogContent title="Registrar gasto" description="Factura o recibo de un proveedor" className="max-w-xl">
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
                  onChange={e => setForm(f => ({ ...f, proveedor_id: e.target.value }))}>
                  <option value="">— Sin proveedor —</option>
                  {provList.map(p => (
                    <SelectOption key={p.id} value={String(p.id)}>{p.nombre}</SelectOption>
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

                <div className="grid grid-cols-3 gap-4">
                  <MoneyInput label="Base imponible (€)" required
                    value={form.base_euros}
                    onChange={v => setForm(f => ({ ...f, base_euros: v }))}
                    error={errors.base_euros} placeholder="0,00" />
                  <Input label="IVA (%)" type="number" min="0" max="21" step="1"
                    value={form.iva_pct}
                    onChange={e => setForm(f => ({ ...f, iva_pct: e.target.value }))} />
                  <Input label="Retención (%)" type="number" min="0" max="100" step="1"
                    value={form.retencion_pct}
                    onChange={e => setForm(f => ({ ...f, retencion_pct: e.target.value }))} />
                </div>

                {basePreview > 0 && (
                  <div className="flex items-center justify-between rounded-md bg-[#161b22] border border-[#30363d] py-2.5 text-[15px]" style={{ paddingLeft: '12px', paddingRight: '12px' }}>
                    <span className="text-[#484f58]">
                      {eur(Math.round(basePreview * 100))} base
                      {cuotaPreview > 0 && ` + ${eur(Math.round(cuotaPreview * 100))} IVA`}
                      {retenPreview > 0 && ` − ${eur(Math.round(retenPreview * 100))} ret.`}
                    </span>
                    <span className="font-medium text-[#e6edf3]">= {eur(Math.round(totalPreview * 100))}</span>
                  </div>
                )}

                <Textarea label="Notas" value={form.notas} onChange={e => setForm(f => ({ ...f, notas: e.target.value }))} rows={2} />
              </div>
              <DialogFooter>
                <DialogClose asChild><Button size="sm" variant="secondary">Cancelar</Button></DialogClose>
                <Button size="sm" variant="primary" onClick={handleSave} disabled={saving}>
                  {saving ? 'Guardando…' : 'Registrar gasto'}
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
  const [previsiones, setPrevisiones] = useState<PrevisionListItem[]>([]);
  const [ocurrencias, setOcurrencias] = useState<OcurrenciaPendiente[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [provList, setProvList] = useState<Proveedor[]>([]);

  const [form, setForm] = useState({
    descripcion:      '',
    proveedor_id:     '',
    importe_euros:    '',
    fijo_o_variable:  'fijo',
    periodicidad:     'mensual',
    fecha_inicio:     new Date().toISOString().slice(0, 10),
    fecha_fin:        '',
    notas:            '',
  });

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
    setForm({
      descripcion: '', proveedor_id: '', importe_euros: '', fijo_o_variable: 'fijo',
      periodicidad: 'mensual', fecha_inicio: new Date().toISOString().slice(0, 10), fecha_fin: '', notas: '',
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!form.descripcion.trim() || !form.importe_euros || Number(form.importe_euros) <= 0) return;
    setSaving(true);
    try {
      const input: PrevisionInput = {
        descripcion:      form.descripcion.trim(),
        proveedor_id:     form.proveedor_id ? Number(form.proveedor_id) : null,
        importe_estimado: Math.round(parseFloat(form.importe_euros) * 100),
        fijo_o_variable:  form.fijo_o_variable,
        periodicidad:     form.periodicidad,
        fecha_inicio:     form.fecha_inicio,
        fecha_fin:        form.fecha_fin || null,
        notas:            form.notas || null,
      };
      await apiPrev.crear(input);
      setDialogOpen(false);
      await load();
    } catch (err: any) {
      await message(err?.mensaje ?? String(err), { title: 'No se pudo crear', kind: 'error' });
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
                    Previsto {o.fecha_prevista}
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
                {['Código','Descripción','Importe estimado','Periodicidad','Próximo aviso','Estado',''].map((h, i) => (
                  <th key={h} className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]" style={i === 0 ? { paddingLeft: '32px' } : undefined}>{h}</th>
                ))}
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
                  </td>
                  <td className="px-8 py-3 tabular-nums text-[#e6edf3]">{eur(p.importe_estimado)}</td>
                  <td className="px-8 py-3"><Badge variant="muted">{PERIODICIDAD_LABEL[p.periodicidad] ?? p.periodicidad}</Badge></td>
                  <td className="px-8 py-3 text-[#8b949e]">{p.proxima_ocurrencia ?? '—'}</td>
                  <td className="px-8 py-3">
                    <Badge variant={p.estado === 'activa' ? 'ok' : p.estado === 'pausada' ? 'warn' : 'muted'}>{p.estado}</Badge>
                  </td>
                  <td className="px-8 py-3">
                    <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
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
        <DialogContent title="Nueva previsión" description="Gasto recurrente que generará avisos para revisar y confirmar" className="max-w-xl">
          <div className="flex flex-col gap-4">
            <Input label="Descripción" required value={form.descripcion}
              onChange={e => setForm(f => ({ ...f, descripcion: e.target.value }))}
              placeholder="Seguro de hogar, IBI, comunidad…" />
            <Select label="Proveedor (opcional)" value={form.proveedor_id}
              onChange={e => setForm(f => ({ ...f, proveedor_id: e.target.value }))}>
              <option value="">— Sin proveedor —</option>
              {provList.map(p => (
                <SelectOption key={p.id} value={String(p.id)}>{p.nombre}</SelectOption>
              ))}
            </Select>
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
              {saving ? 'Guardando…' : 'Crear previsión'}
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
