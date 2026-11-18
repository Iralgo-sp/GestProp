import { useEffect, useState, useCallback } from 'react';
import { ArrowDownCircle, Search, Link2, Ban, Trash2, Banknote } from 'lucide-react';
import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Badge }       from '@/components/ui/badge';
import { Input, MoneyInput } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { confirm, message } from '@/components/ui/confirm-dialog';
import {
  cobros as api, facturas as apiFac, cuentas as apiCuentas, arrendatarios as apiArr,
  type CobroListItem, type FacturaListItem, type CobroAsignacionItem, type CuentaBancaria, type CuentaBancariaRef,
} from '@/api';
import { useTitular } from '@/context/TitularContext';
import { eur, fDate } from '@/lib/utils';
import { useSort } from '@/hooks/useSort';
import { SortTh } from '@/components/ui/SortTh';

const MEDIO_LABEL: Record<string, string> = {
  transferencia: 'Transferencia',
  recibo:        'Domiciliación',
  efectivo:      'Efectivo',
  bizum:         'Bizum',
  cheque:        'Cheque',
  otro:          'Otro',
};

const ESTADO_VARIANT: Record<string, 'ok'|'warn'|'default'|'muted'|'danger'> = {
  sin_asignar: 'warn',
  parcial:     'warn',
  asignado:    'ok',
  anulado:     'danger',
};
const ESTADO_LABEL: Record<string, string> = {
  sin_asignar: 'Sin asignar',
  parcial:     'Parcial',
  asignado:    'Asignado',
  anulado:     'Anulado',
};

// ── Página ────────────────────────────────────────────────────

export function CobrosPage() {
  const { activoId } = useTitular();
  const [facturasPendientes, setFacturasPendientes] = useState<FacturaListItem[]>([]);
  const [cobrosItems, setCobrosItems] = useState<CobroListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [facturas, cobros] = await Promise.all([apiFac.listar(activoId), api.listar(activoId)]);
      setFacturasPendientes(facturas.filter(f => (f.estado === 'emitida' || f.estado === 'cobro_parcial') && f.pendiente > 0));
      setCobrosItems(cobros);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [activoId]);

  useEffect(() => { load(); }, [load]);

  async function handleEliminar(c: CobroListItem) {
    const ok = await confirm(
      `¿Eliminar definitivamente el cobro anulado "${c.codigo}"? Se perderá su rastro de auditoría. Esta acción no se puede deshacer.`,
      { title: 'Eliminar cobro', kind: 'warning' },
    );
    if (!ok) return;
    try { await api.eliminar(c.id); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo eliminar', kind: 'error' }); }
  }

  async function handleAnular(c: CobroListItem) {
    const ok = await confirm(`¿Anular el cobro "${c.codigo}"? Esta acción no se puede deshacer.`, { title: 'Anular cobro', kind: 'warning' });
    if (!ok) return;
    try { await api.anular(c.id); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se puede anular', kind: 'error' }); }
  }

  const q = search.toLowerCase();
  const facturasFiltradas = facturasPendientes.filter(f =>
    !q ||
    (f.numero_completo ?? f.codigo).toLowerCase().includes(q) ||
    (f.arrendatario_nombre ?? '').toLowerCase().includes(q) ||
    (f.inmueble_direccion ?? '').toLowerCase().includes(q));
  const cobrosFiltrados = cobrosItems.filter(c =>
    !q ||
    c.codigo.toLowerCase().includes(q) ||
    (c.referencia ?? '').toLowerCase().includes(q));

  const { sorted: sortedFacturas,  sortField: sfFact, sortDir: sdFact, onSort: osFact } = useSort(facturasFiltradas, 'sort:cobros:pendientes');
  const { sorted: sortedCobros, sortField: sfCobros, sortDir: sdCobros, onSort: osCobros } = useSort(cobrosFiltrados, 'sort:cobros:historial');

  const totalPendiente = facturasFiltradas.reduce((s, f) => s + f.pendiente, 0);

  return (
    <>
      <PageHeader
        title="Cobros"
        subtitle={loading ? '' : `${facturasFiltradas.length} factura${facturasFiltradas.length !== 1 ? 's' : ''} pendiente${facturasFiltradas.length !== 1 ? 's' : ''}${totalPendiente > 0 ? ` · ${eur(totalPendiente)}` : ''}`}
        popoutRuta="/cobros"
      />

      <div className="border-b border-[#30363d] py-2.5" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
        <div className="flex items-center h-9 w-72 rounded-md border border-[#30363d] bg-[#0d1117] focus-within:border-[#58a6ff]" style={{ paddingLeft: '10px', paddingRight: '10px' }}>
          <Search size={15} className="text-[#484f58] shrink-0" style={{ marginRight: '8px' }} />
          <input type="text" placeholder="Buscar factura, cobro, arrendatario…" value={search} onChange={e => setSearch(e.target.value)} autoComplete="off"
            className="flex-1 min-w-0 bg-transparent text-[15px] text-[#e6edf3] placeholder:text-[#484f58] outline-none" />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-[#484f58] text-[16px]">Cargando…</div>
        ) : (
          <>
            <section>
              <h3 className="py-2.5 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] border-b border-[#21262d]" style={{ paddingLeft: '32px' }}>
                Facturas pendientes de cobro ({facturasFiltradas.length})
              </h3>
              {facturasFiltradas.length === 0 ? (
                <EmptyState />
              ) : (
                <table className="w-full text-[16px]">
                  <thead className="sticky top-0 z-10 bg-[#0d1117]">
                    <tr className="border-b border-[#30363d] text-left">
                      {(['Número','Vencimiento','Arrendatario','Importe','Pendiente',''] as const).map((h, i) => {
                        const keys = ['numero_completo','fecha_vencimiento','arrendatario_nombre','total','pendiente',null];
                        return <SortTh key={h||'actions'} label={h} sortKey={keys[i]} current={sfFact} dir={sdFact} onSort={osFact}
                          className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]"
                          style={i === 0 ? { paddingLeft: '32px' } : undefined}
                        />;
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedFacturas.map(f => {
                      const vencida = f.fecha_vencimiento && f.fecha_vencimiento < new Date().toISOString().slice(0, 10);
                      return (
                        <tr key={f.id} className="group border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                          <td className="px-8 py-3" style={{ paddingLeft: '32px' }}><span className="font-mono text-[15px] text-[#e6edf3] font-medium">{f.numero_completo ?? f.codigo}</span></td>
                          <td className={`px-8 py-3 ${vencida ? 'text-[#f85149]' : 'text-[#8b949e]'}`}>{fDate(f.fecha_vencimiento)}</td>
                          <td className="px-8 py-3">
                            <p className="text-[#e6edf3]">{f.arrendatario_nombre ?? '—'}</p>
                          </td>
                          <td className="px-8 py-3 tabular-nums text-[#8b949e]">{eur(f.total)}</td>
                          <td className="px-8 py-3 tabular-nums font-medium text-[#d29922]">{eur(f.pendiente)}</td>
                          <td className="px-8 py-3">
                            <div className="flex items-center ">
                              <CobrarFacturaBtn factura={f} onDone={load} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </section>

            <section>
              <h3 className="py-2.5 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] border-b border-[#21262d]" style={{ paddingLeft: '32px' }}>
                Historial de cobros ({cobrosFiltrados.length})
              </h3>
              {cobrosFiltrados.length === 0 ? (
                <p className="py-6 text-[15px] text-[#484f58]" style={{ paddingLeft: '32px' }}>Todavía no se ha registrado ningún cobro</p>
              ) : (
                <table className="w-full text-[16px]">
                  <thead className="sticky top-0 z-10 bg-[#0d1117]">
                    <tr className="border-b border-[#30363d] text-left">
                      {(['Código','Fecha','Importe','Medio','Referencia','Factura','Pendiente','Estado',''] as const).map((h, i) => {
                        const keys = ['codigo','fecha','importe','medio','referencia','factura_numero','pendiente','estado',null];
                        return <SortTh key={h||'actions'} label={h} sortKey={keys[i]} current={sfCobros} dir={sdCobros} onSort={osCobros}
                          className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]"
                          style={i === 0 ? { paddingLeft: '32px' } : undefined}
                        />;
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedCobros.map(c => (
                      <tr key={c.id} className="group border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                        <td className="px-8 py-3" style={{ paddingLeft: '32px' }}><span className="font-mono text-[15px] text-[#8b949e]">{c.codigo}</span></td>
                        <td className="px-8 py-3 text-[#8b949e]">{fDate(c.fecha)}</td>
                        <td className="px-8 py-3 tabular-nums font-medium text-[#e6edf3]">{eur(c.importe)}</td>
                        <td className="px-8 py-3"><Badge variant="muted">{MEDIO_LABEL[c.medio] ?? c.medio}</Badge></td>
                        <td className="px-8 py-3 font-mono text-[15px] text-[#8b949e]">{c.referencia ?? '—'}</td>
                        <td className="px-8 py-3 font-mono text-[15px] text-[#8b949e]">
                          {c.factura_numero
                            ? <>{c.factura_numero}{c.num_facturas > 1 && ` +${c.num_facturas - 1}`}</>
                            : '—'
                          }
                        </td>
                        <td className="px-8 py-3 tabular-nums">
                          {c.pendiente != null && c.pendiente > 0
                            ? <span className="text-[#d29922] font-medium">{eur(c.pendiente)}</span>
                            : <span className="text-[#3fb950]">—</span>
                          }
                        </td>
                        <td className="px-8 py-3">
                          <Badge variant={ESTADO_VARIANT[c.estado] ?? 'muted'}>
                            {ESTADO_LABEL[c.estado] ?? c.estado}
                          </Badge>
                        </td>
                        <td className="px-8 py-3">
                          <div className="flex items-center gap-1.5 ">
                            {c.estado !== 'anulado' ? (
                              <>
                                <AsignarCobroBtn cobro={c} onDone={load} />
                                {c.estado === 'sin_asignar' && (
                                  <button onClick={() => handleAnular(c)} title="Anular" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                                    <Ban size={15} />
                                  </button>
                                )}
                              </>
                            ) : (
                              <button onClick={() => handleEliminar(c)} title="Eliminar definitivamente" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}
      </div>
    </>
  );
}

// ── Cobrar una factura pendiente ──────────────────────────────

function CobrarFacturaBtn({ factura, onDone }: { factura: FacturaListItem; onDone: () => void }) {
  const { activoId } = useTitular();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cuentasBancarias, setCuentasBancarias] = useState<CuentaBancaria[]>([]);
  const [cuentaAsignada, setCuentaAsignada] = useState<CuentaBancariaRef | null>(null);
  const [form, setForm] = useState({
    fecha: new Date().toISOString().slice(0, 10),
    importe_euros: '',
    medio: 'transferencia',
    referencia: '',
    cuenta_bancaria_id: '' as number | '',
  });

  function openDialog() {
    setOpen(true);
    setCuentaAsignada(null);
    if (activoId && factura.arrendatario_id) {
      apiArr.obtenerCuentaBancaria(factura.arrendatario_id, activoId).then(ref => {
        if (ref) {
          setCuentaAsignada(ref);
          setForm(f => ({ ...f, medio: 'transferencia', cuenta_bancaria_id: ref.cuenta_bancaria_id }));
        } else {
          apiCuentas.listar(activoId).then(cs => {
            setCuentasBancarias(cs);
            setForm(f => ({ ...f, cuenta_bancaria_id: cs.find(c => c.es_predeterminada)?.id ?? '' }));
          });
        }
      });
    }
    setForm({
      fecha: new Date().toISOString().slice(0, 10),
      importe_euros: (factura.pendiente / 100).toFixed(2),
      medio: 'transferencia',
      referencia: '',
      cuenta_bancaria_id: '',
    });
  }

  async function handleCobrar() {
    if (!activoId || !form.importe_euros || Number(form.importe_euros) <= 0) return;
    setSaving(true);
    try {
      const importe = Math.round(parseFloat(form.importe_euros) * 100);
      await api.cobrarDirecto({
        fecha: form.fecha,
        importe,
        medio: form.medio,
        titular_id: activoId,
        arrendatario_id: factura.arrendatario_id,
        referencia: form.referencia || null,
        notas: null,
        factura_id: factura.id,
        cuenta_bancaria_id: form.medio === 'efectivo' || form.cuenta_bancaria_id === '' ? null : Number(form.cuenta_bancaria_id),
      });
      setOpen(false);
      onDone();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo registrar el cobro', kind: 'error' });
    } finally { setSaving(false); }
  }

  return (
    <>
      <Button size="sm" variant="primary" onClick={openDialog}>
        <Banknote size={15} /> Cobrar
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={`Cobrar ${factura.numero_completo ?? factura.codigo}`} description={`${factura.arrendatario_nombre ?? '—'} · pendiente ${eur(factura.pendiente)}`}>
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4">
              <Input label="Fecha" required type="date" value={form.fecha} onChange={e => setForm(f => ({ ...f, fecha: e.target.value }))} />
              <MoneyInput label="Importe (€)" required value={form.importe_euros}
                onChange={v => setForm(f => ({ ...f, importe_euros: v }))} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Select label="Medio de pago" value={form.medio} onChange={e => setForm(f => ({ ...f, medio: e.target.value }))}>
                <SelectOption value="transferencia">Transferencia</SelectOption>
                <SelectOption value="recibo">Domiciliación (recibo)</SelectOption>
                <SelectOption value="efectivo">Efectivo</SelectOption>
                <SelectOption value="bizum">Bizum</SelectOption>
                <SelectOption value="cheque">Cheque</SelectOption>
                <SelectOption value="otro">Otro</SelectOption>
              </Select>
              <Input label="Referencia (opcional)" value={form.referencia}
                onChange={e => setForm(f => ({ ...f, referencia: e.target.value }))} placeholder="REF-001" />
            </div>
            {form.medio !== 'efectivo' && cuentaAsignada ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-[14px] font-medium text-[#8b949e]">Cuenta bancaria</span>
                <p className="text-[15px] text-[#e6edf3]">
                  {cuentaAsignada.alias} <span className="text-[14px] text-[#484f58]">— asignada en la ficha del arrendatario</span>
                </p>
              </div>
            ) : form.medio !== 'efectivo' && cuentasBancarias.length > 0 && (
              <Select label="Cuenta bancaria" value={form.cuenta_bancaria_id === '' ? '' : String(form.cuenta_bancaria_id)}
                onChange={e => setForm(f => ({ ...f, cuenta_bancaria_id: e.target.value === '' ? '' : Number(e.target.value) }))}>
                <SelectOption value="">— Sin especificar —</SelectOption>
                {cuentasBancarias.map(c => <SelectOption key={c.id} value={String(c.id)}>{c.alias}</SelectOption>)}
              </Select>
            )}
            {Number(form.importe_euros) > factura.pendiente / 100 && (
              <p className="text-[14px] text-[#d29922]">
                El importe supera lo pendiente de esta factura; el resto quedará disponible en el cobro para asignar a otra.
              </p>
            )}
          </div>
          <DialogFooter className="border-t-0">
            <DialogClose asChild><Button size="sm" variant="secondary">Cancelar</Button></DialogClose>
            <Button size="sm" variant="primary" onClick={handleCobrar} disabled={saving}>
              {saving ? 'Registrando…' : 'Registrar cobro'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Reasignar / anular desde el historial ─────────────────────

function AsignarCobroBtn({ cobro, onDone }: { cobro: CobroListItem; onDone: () => void }) {
  const { activoId } = useTitular();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [facturasPendientes, setFacturasPendientes] = useState<FacturaListItem[]>([]);
  const [asignaciones, setAsignaciones] = useState<CobroAsignacionItem[]>([]);
  const [facturaId, setFacturaId] = useState('');
  const [importeEuros, setImporteEuros] = useState('');
  const [fecha, setFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openDialog() {
    setOpen(true);
    setLoading(true);
    setError(null);
    try {
      const [facturas, asigs] = await Promise.all([
        apiFac.listar(activoId),
        api.asignaciones(cobro.id),
      ]);
      setFacturasPendientes(facturas.filter(f => (f.estado === 'emitida' || f.estado === 'cobro_parcial') && f.pendiente > 0));
      setAsignaciones(asigs);
      setFacturaId('');
      setImporteEuros('');
      setFecha(new Date().toISOString().slice(0, 10));
    } catch (e: any) {
      setError(e?.mensaje ?? String(e));
    } finally { setLoading(false); }
  }

  function onPickFactura(id: string) {
    setFacturaId(id);
    const f = facturasPendientes.find(x => String(x.id) === id);
    if (f) {
      const sugerido = Math.min(f.pendiente, cobro.pendiente);
      setImporteEuros((sugerido / 100).toFixed(2));
    }
  }

  async function handleAsignar() {
    if (!facturaId) return;
    setSaving(true);
    setError(null);
    try {
      await api.asignar({
        cobro_id: cobro.id,
        factura_id: Number(facturaId),
        importe: Math.round(parseFloat(importeEuros || '0') * 100),
        fecha,
      });
      await openDialog();
      onDone();
    } catch (e: any) {
      setError(e?.mensaje ?? String(e));
    } finally { setSaving(false); }
  }

  async function handleAnularAsignacion(a: CobroAsignacionItem) {
    const ok = await confirm('¿Anular esta asignación? El importe volverá a estar disponible en el cobro.', { title: 'Anular asignación', kind: 'warning' });
    if (!ok) return;
    try {
      await api.anular_asignacion(a.id);
      await openDialog();
      onDone();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo anular', kind: 'error' });
    }
  }

  return (
    <>
      <button onClick={openDialog} title="Asignar a factura" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#58a6ff]/10 hover:text-[#58a6ff]">
        <Link2 size={15} />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={`Asignar cobro ${cobro.codigo}`} description={`Importe total ${eur(cobro.importe)} · pendiente ${eur(cobro.pendiente)}`} className="max-w-xl">
          {loading ? (
            <div className="py-8 text-center text-[15px] text-[#484f58]">Cargando…</div>
          ) : (
            <div className="flex flex-col gap-4">
              {asignaciones.length > 0 && (
                <div className="flex flex-col gap-2">
                  <p className="text-[14px] font-medium text-[#8b949e]">Asignaciones existentes</p>
                  <div className="rounded-md border border-[#30363d] divide-y divide-[#21262d]" style={{ padding: '8px 12px' }}>
                    {asignaciones.map(a => (
                      <div key={a.id} className="flex items-center justify-between px-3 py-2.5 text-[15px]">
                        <div>
                          <span className="font-mono text-[#8b949e]">{a.factura_numero ?? '—'}</span>
                          <span className="ml-2 text-[#484f58]">{fDate(a.fecha)}</span>
                          {a.anulada && <Badge variant="muted">Anulada</Badge>}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={a.anulada ? 'text-[#484f58] line-through' : 'text-[#e6edf3] font-medium'}>{eur(a.importe)}</span>
                          {!a.anulada && (
                            <button onClick={() => handleAnularAsignacion(a)} title="Anular asignación" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {cobro.pendiente > 0 ? (
                <div className="flex flex-col gap-3 rounded-md border border-[#30363d] p-3">
                  <Select label="Factura pendiente" value={facturaId} onChange={e => onPickFactura(e.target.value)}>
                    <option value="">— Selecciona factura —</option>
                    {facturasPendientes.map(f => (
                      <SelectOption key={f.id} value={String(f.id)}>
                        {f.numero_completo ?? f.codigo} — {f.arrendatario_nombre ?? '—'} · pendiente {eur(f.pendiente)}
                      </SelectOption>
                    ))}
                  </Select>
                  <div className="grid grid-cols-2 gap-4">
                    <MoneyInput label="Importe a asignar (€)" value={importeEuros}
                      onChange={setImporteEuros} />
                    <Input label="Fecha" type="date" value={fecha} onChange={e => setFecha(e.target.value)} />
                  </div>
                  <Button size="sm" variant="primary" onClick={handleAsignar} disabled={!facturaId || saving} className="self-end">
                    {saving ? 'Asignando…' : 'Asignar'}
                  </Button>
                </div>
              ) : (
                <p className="text-[15px] text-[#3fb950]">Este cobro ya está completamente asignado.</p>
              )}

              {error && (
                <div className="rounded-md border border-[#f85149]/40 bg-[#f85149]/10 px-4 py-3 text-[15px] text-[#f85149]">
                  {error}
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">Cerrar</Button></DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-10 gap-2">
      <ArrowDownCircle size={28} className="text-[#484f58]" strokeWidth={1.5} />
      <p className="text-[15px] text-[#484f58]">Sin facturas pendientes de cobro</p>
    </div>
  );
}
