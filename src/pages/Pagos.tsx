import { useEffect, useState, useCallback } from 'react';
import { Plus, ArrowUpCircle, Search, Link2, Ban, Trash2, CreditCard } from 'lucide-react';
import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Badge }       from '@/components/ui/badge';
import { Input, Textarea, MoneyInput } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { confirm, message } from '@/components/ui/confirm-dialog';
import {
  pagos as api, proveedores as apiProv, gastos as apiGas, cuentas as apiCuentas,
  type PagoRegistrarInput, type PagoListItem, type GastoListItem, type PagoAsignacionItem, type CuentaBancaria, type CuentaBancariaRef,
} from '@/api';
import type { Proveedor } from '@/types';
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

const today = new Date().toISOString().slice(0, 10);

// ── Página ────────────────────────────────────────────────────

export function PagosPage() {
  const { activoId } = useTitular();
  const [items, setItems]                     = useState<PagoListItem[]>([]);
  const [gastosPendientes, setGastosPendientes] = useState<GastoListItem[]>([]);
  const [loading, setLoading]                 = useState(true);
  const [search, setSearch]                   = useState('');
  const [dialogOpen, setDialogOpen]           = useState(false);
  const [saving, setSaving]                   = useState(false);
  const [provList, setProvList]               = useState<Proveedor[]>([]);
  const [cuentasBancarias, setCuentasBancarias] = useState<CuentaBancaria[]>([]);

  const [form, setForm] = useState({
    fecha:          new Date().toISOString().slice(0, 10),
    importe_euros:  '',
    medio:          'transferencia',
    referencia:     '',
    proveedor_id:   '',
    notas:          '',
    cuenta_bancaria_id: '' as number | '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pagosData, gastosData] = await Promise.all([
        api.listar(activoId),
        apiGas.listar(activoId),
      ]);
      setItems(pagosData);
      setGastosPendientes(gastosData.filter(g => g.estado === 'registrado' && g.pendiente > 0));
    }
    catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [activoId]);

  useEffect(() => { load(); }, [load]);

  function openNew() {
    apiProv.listar().then(setProvList);
    if (activoId) apiCuentas.listar(activoId).then(cs => {
      setCuentasBancarias(cs);
      setForm(f => ({ ...f, cuenta_bancaria_id: cs.find(c => c.es_predeterminada)?.id ?? '' }));
    });
    setForm({
      fecha: new Date().toISOString().slice(0, 10),
      importe_euros: '', medio: 'transferencia', referencia: '', proveedor_id: '', notas: '',
      cuenta_bancaria_id: '',
    });
    setErrors({});
    setDialogOpen(true);
  }

  async function handleSave() {
    const e: Record<string, string> = {};
    if (!activoId)                                               e.fecha         = 'Selecciona un titular antes de registrar el pago';
    if (!form.fecha)                                             e.fecha         = 'La fecha es obligatoria';
    if (!form.importe_euros || Number(form.importe_euros) <= 0)  e.importe_euros = 'El importe debe ser mayor que 0';
    if (Object.keys(e).length > 0) { setErrors(e); return; }
    setSaving(true);
    try {
      const input: PagoRegistrarInput = {
        fecha:         form.fecha,
        importe:       Math.round(parseFloat(form.importe_euros) * 100),
        medio:         form.medio,
        titular_id:    activoId as number,
        referencia:    form.referencia || null,
        proveedor_id:  form.proveedor_id ? Number(form.proveedor_id) : null,
        notas:         form.notas || null,
        cuenta_bancaria_id: form.medio === 'efectivo' || form.cuenta_bancaria_id === '' ? null : Number(form.cuenta_bancaria_id),
      };
      await api.registrar(input);
      setDialogOpen(false);
      await load();
    } catch (err: any) {
      await message(err?.mensaje ?? String(err), { title: 'Error al guardar', kind: 'error' });
    }
    finally { setSaving(false); }
  }

  async function handleAnular(p: PagoListItem) {
    const ok = await confirm(`¿Anular el pago "${p.codigo}"? Esta acción no se puede deshacer.`, { title: 'Anular pago', kind: 'warning' });
    if (!ok) return;
    try { await api.anular(p.id); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se puede anular', kind: 'error' }); }
  }

  async function handleEliminar(p: PagoListItem) {
    const ok = await confirm(
      `¿Eliminar definitivamente el pago anulado "${p.codigo}"? Se perderá su rastro de auditoría. Esta acción no se puede deshacer.`,
      { title: 'Eliminar pago', kind: 'warning' },
    );
    if (!ok) return;
    try { await api.eliminar(p.id); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo eliminar', kind: 'error' }); }
  }

  const filtered = items.filter(i => {
    const q = search.toLowerCase();
    return !q || i.codigo.toLowerCase().includes(q) || (i.referencia ?? '').toLowerCase().includes(q);
  });

  const gastosFiltrados = gastosPendientes.filter(g => {
    const q = search.toLowerCase();
    return !q
      || (g.proveedor_nombre ?? '').toLowerCase().includes(q)
      || (g.descripcion ?? '').toLowerCase().includes(q)
      || (g.numero_documento ?? '').toLowerCase().includes(q);
  });

  const { sorted: sortedPendientes, sortField: sfPend, sortDir: sdPend, onSort: osPend } = useSort(gastosFiltrados, 'sort:pagos:pendientes');
  const { sorted: sortedHistorial,  sortField: sfHist, sortDir: sdHist, onSort: osHist } = useSort(filtered, 'sort:pagos:historial');

  const totalPendienteGastos = gastosPendientes.reduce((s, g) => s + g.pendiente, 0);

  return (
    <>
      <PageHeader
        title="Pagos"
        subtitle={loading ? '' : `${gastosPendientes.length} gasto${gastosPendientes.length !== 1 ? 's' : ''} pendiente${gastosPendientes.length !== 1 ? 's' : ''} · ${eur(totalPendienteGastos)}`}
        popoutRuta="/pagos"
        actions={<Button size="sm" variant="primary" onClick={openNew} disabled={activoId === null} title={activoId === null ? 'Selecciona un titular para registrar pagos' : undefined}><Plus size={15} /> Registrar pago</Button>}
      />

      <div className="border-b border-[#30363d] py-2.5" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
        <div className="flex items-center h-9 w-72 rounded-md border border-[#30363d] bg-[#0d1117] focus-within:border-[#58a6ff]" style={{ paddingLeft: '10px', paddingRight: '10px' }}>
          <Search size={15} className="text-[#484f58] shrink-0" style={{ marginRight: '8px' }} />
          <input type="text" placeholder="Buscar proveedor, descripción, código…" value={search} onChange={e => setSearch(e.target.value)} autoComplete="off"
            className="flex-1 min-w-0 bg-transparent text-[15px] text-[#e6edf3] placeholder:text-[#484f58] outline-none" />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-[#484f58] text-[16px]">Cargando…</div>
        ) : (
          <>
            {/* ── Gastos pendientes de pago ── */}
            <section>
              <div className="flex items-center gap-3 border-b border-[#30363d] bg-[#161b22] px-8 py-3" style={{ paddingLeft: '32px' }}>
                <h3 className="text-[14px] font-semibold uppercase tracking-widest text-[#484f58]">
                  Gastos pendientes de pago
                </h3>
                {gastosFiltrados.length > 0 && (
                  <Badge variant="warn">{gastosFiltrados.length}</Badge>
                )}
              </div>
              {gastosFiltrados.length === 0 ? (
                <div className="flex items-center gap-2 px-8 py-5 text-[15px] text-[#484f58]" style={{ paddingLeft: '32px' }}>
                  No hay gastos pendientes de pago{search ? ' que coincidan con la búsqueda' : ''}.
                </div>
              ) : (
                <table className="w-full text-[16px]">
                  <thead className="sticky top-0 z-10 bg-[#0d1117]">
                    <tr className="border-b border-[#30363d] text-left">
                      {(['Proveedor', 'Descripción / N.º doc.', 'Fecha doc.', 'Vencimiento', 'Total', 'Pendiente', ''] as const).map((h, i) => {
                        const keys = ['proveedor_nombre','descripcion','fecha_documento','fecha_vencimiento','total','pendiente',null];
                        return <SortTh key={h||'actions'} label={h} sortKey={keys[i]} current={sfPend} dir={sdPend} onSort={osPend}
                          className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]"
                          style={i === 0 ? { paddingLeft: '32px' } : undefined}
                        />;
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedPendientes.map(g => (
                      <tr key={g.id} className="group border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                        <td className="px-8 py-3 font-medium text-[#e6edf3]" style={{ paddingLeft: '32px' }}>{g.proveedor_nombre ?? <span className="text-[#484f58]">—</span>}</td>
                        <td className="px-8 py-3 max-w-[220px]">
                          {g.numero_documento && <p className="font-mono text-[14px] text-[#484f58]">{g.numero_documento}</p>}
                          <p className="text-[#8b949e] truncate">{g.descripcion ?? '—'}</p>
                        </td>
                        <td className="px-8 py-3 text-[#8b949e]">{g.fecha_documento ? fDate(g.fecha_documento) : '—'}</td>
                        <td className="px-8 py-3">
                          {g.fecha_vencimiento
                            ? <span className={g.fecha_vencimiento < today ? 'text-[#f85149] font-medium' : 'text-[#8b949e]'}>{fDate(g.fecha_vencimiento)}</span>
                            : <span className="text-[#484f58]">—</span>
                          }
                        </td>
                        <td className="px-8 py-3 tabular-nums text-[#8b949e]">{eur(g.total)}</td>
                        <td className="px-8 py-3 tabular-nums font-medium text-[#d29922]">{eur(g.pendiente)}</td>
                        <td className="px-8 py-3">
                          <PagarGastoBtn gasto={g} onDone={load} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            {/* ── Historial de pagos ── */}
            <section>
              <div className="flex items-center gap-3 border-b border-t border-[#30363d] bg-[#161b22] px-8 py-3" style={{ paddingLeft: '32px' }}>
                <h3 className="text-[14px] font-semibold uppercase tracking-widest text-[#484f58]">Historial de pagos</h3>
                {filtered.length > 0 && (
                  <span className="text-[14px] text-[#484f58]">{filtered.length}</span>
                )}
              </div>
              {filtered.length === 0 ? (
                <EmptyState hasItems={items.length > 0} onNew={openNew} />
              ) : (
                <table className="w-full text-[16px]">
                  <thead className="sticky top-0 z-10 bg-[#0d1117]">
                    <tr className="border-b border-[#30363d] text-left">
                      {(['Código', 'Fecha', 'Importe', 'Medio', 'Proveedor', 'Pendiente', 'Estado', ''] as const).map((h, i) => {
                        const keys = ['codigo','fecha','importe','medio','proveedor_nombre','pendiente','estado',null];
                        return <SortTh key={h||'actions'} label={h} sortKey={keys[i]} current={sfHist} dir={sdHist} onSort={osHist}
                          className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]"
                          style={i === 0 ? { paddingLeft: '32px' } : undefined}
                        />;
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedHistorial.map(p => (
                      <tr key={p.id} className="group border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                        <td className="px-8 py-3" style={{ paddingLeft: '32px' }}><span className="font-mono text-[15px] text-[#8b949e]">{p.codigo}</span></td>
                        <td className="px-8 py-3 text-[#8b949e]">{fDate(p.fecha)}</td>
                        <td className="px-8 py-3 tabular-nums font-medium text-[#e6edf3]">{eur(p.importe)}</td>
                        <td className="px-8 py-3"><Badge variant="muted">{MEDIO_LABEL[p.medio] ?? p.medio}</Badge></td>
                        <td className="px-8 py-3 text-[#8b949e]">{p.proveedor_nombre ?? '—'}</td>
                        <td className="px-8 py-3 tabular-nums">
                          {p.pendiente > 0
                            ? <span className="text-[#d29922] font-medium">{eur(p.pendiente)}</span>
                            : <span className="text-[#3fb950]">—</span>
                          }
                        </td>
                        <td className="px-8 py-3">
                          <Badge variant={ESTADO_VARIANT[p.estado] ?? 'muted'}>
                            {ESTADO_LABEL[p.estado] ?? p.estado}
                          </Badge>
                        </td>
                        <td className="px-8 py-3">
                          <div className="flex items-center gap-1.5">
                            {p.estado !== 'anulado' ? (
                              <>
                                <AsignarPagoBtn pago={p} onDone={load} />
                                {p.estado === 'sin_asignar' && (
                                  <button onClick={() => handleAnular(p)} title="Anular" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                                    <Ban size={15} />
                                  </button>
                                )}
                              </>
                            ) : (
                              <button onClick={() => handleEliminar(p)} title="Eliminar definitivamente" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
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

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent title="Registrar pago" description="Pago realizado a un proveedor">
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4">
              <Input label="Fecha" required type="date" value={form.fecha}
                onChange={e => setForm(f => ({ ...f, fecha: e.target.value }))}
                error={errors.fecha} />
              <MoneyInput label="Importe (€)" required
                value={form.importe_euros}
                onChange={v => setForm(f => ({ ...f, importe_euros: v }))}
                error={errors.importe_euros} placeholder="0,00" />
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
              <Input label="Referencia / concepto" value={form.referencia}
                onChange={e => setForm(f => ({ ...f, referencia: e.target.value }))} placeholder="REF-001" />
            </div>
            <Select label="Proveedor (opcional)" value={form.proveedor_id}
              onChange={e => setForm(f => ({ ...f, proveedor_id: e.target.value }))}>
              <option value="">— Sin proveedor —</option>
              {provList.map(p => (
                <SelectOption key={p.id} value={String(p.id)}>{p.nombre}</SelectOption>
              ))}
            </Select>
            {form.medio !== 'efectivo' && cuentasBancarias.length > 0 && (
              <Select label="Cuenta bancaria" value={form.cuenta_bancaria_id === '' ? '' : String(form.cuenta_bancaria_id)}
                onChange={e => setForm(f => ({ ...f, cuenta_bancaria_id: e.target.value === '' ? '' : Number(e.target.value) }))}>
                <SelectOption value="">— Sin especificar —</SelectOption>
                {cuentasBancarias.map(c => <SelectOption key={c.id} value={String(c.id)}>{c.alias}</SelectOption>)}
              </Select>
            )}
            <Textarea label="Notas" value={form.notas} onChange={e => setForm(f => ({ ...f, notas: e.target.value }))} rows={2} />
          </div>
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">Cancelar</Button></DialogClose>
            <Button size="sm" variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Guardando…' : 'Registrar pago'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── PagarGastoBtn ─────────────────────────────────────────────

function PagarGastoBtn({ gasto, onDone }: { gasto: GastoListItem; onDone: () => void }) {
  const { activoId } = useTitular();
  const [open, setOpen]     = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState<string | null>(null);
  const [cuentasBancarias, setCuentasBancarias] = useState<CuentaBancaria[]>([]);
  const [cuentaAsignada, setCuentaAsignada] = useState<CuentaBancariaRef | null>(null);

  const [form, setForm] = useState({
    fecha:         new Date().toISOString().slice(0, 10),
    importe_euros: '',
    medio:         'transferencia',
    referencia:    '',
    cuenta_bancaria_id: '' as number | '',
  });

  function openDialog() {
    setCuentaAsignada(null);
    if (activoId && gasto.proveedor_id) {
      apiProv.obtenerCuentaBancaria(gasto.proveedor_id, activoId).then(ref => {
        if (ref) {
          setCuentaAsignada(ref);
          setForm(f => ({ ...f, medio: 'recibo', cuenta_bancaria_id: ref.cuenta_bancaria_id }));
        } else {
          apiCuentas.listar(activoId).then(cs => {
            setCuentasBancarias(cs);
            setForm(f => ({ ...f, cuenta_bancaria_id: cs.find(c => c.es_predeterminada)?.id ?? '' }));
          });
        }
      });
    }
    setForm({
      fecha:         new Date().toISOString().slice(0, 10),
      importe_euros: (gasto.pendiente / 100).toFixed(2),
      medio:         'transferencia',
      referencia:    '',
      cuenta_bancaria_id: '',
    });
    setError(null);
    setOpen(true);
  }

  async function handlePagar() {
    if (!activoId) {
      setError('Selecciona un titular antes de registrar el pago');
      return;
    }
    if (!form.importe_euros || Number(form.importe_euros) <= 0) {
      setError('El importe debe ser mayor que 0');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const importe = Math.round(parseFloat(form.importe_euros) * 100);
      await api.pagarDirecto({
        fecha:      form.fecha,
        importe,
        medio:      form.medio,
        titular_id: activoId as number,
        referencia: form.referencia || null,
        notas:      null,
        gasto_id:   gasto.id,
        cuenta_bancaria_id: form.medio === 'efectivo' || form.cuenta_bancaria_id === '' ? null : Number(form.cuenta_bancaria_id),
      });
      setOpen(false);
      onDone();
    } catch (e: any) {
      setError(e?.mensaje ?? String(e));
    } finally { setSaving(false); }
  }

  return (
    <>
      <button onClick={openDialog} title="Registrar pago" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#58a6ff]/10 hover:text-[#58a6ff]">
        <CreditCard size={15} />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Registrar pago" description={`${gasto.proveedor_nombre ?? 'Gasto'} ${gasto.codigo} · pendiente ${eur(gasto.pendiente)}`}>
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4">
              <Input label="Fecha" required type="date" value={form.fecha}
                onChange={e => setForm(f => ({ ...f, fecha: e.target.value }))} />
              <MoneyInput label="Importe (€)" required
                value={form.importe_euros}
                onChange={v => setForm(f => ({ ...f, importe_euros: v }))}
                placeholder="0,00" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Select label="Medio de pago" value={form.medio}
                onChange={e => setForm(f => ({ ...f, medio: e.target.value }))}>
                <SelectOption value="transferencia">Transferencia</SelectOption>
                <SelectOption value="recibo">Domiciliación (recibo)</SelectOption>
                <SelectOption value="efectivo">Efectivo</SelectOption>
                <SelectOption value="bizum">Bizum</SelectOption>
                <SelectOption value="cheque">Cheque</SelectOption>
                <SelectOption value="otro">Otro</SelectOption>
              </Select>
              <Input label="Referencia / concepto" value={form.referencia}
                onChange={e => setForm(f => ({ ...f, referencia: e.target.value }))} placeholder="REF-001" />
            </div>
            {form.medio !== 'efectivo' && cuentaAsignada ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-[14px] font-medium text-[#8b949e]">Cuenta bancaria</span>
                <p className="text-[15px] text-[#e6edf3]">
                  {cuentaAsignada.alias} <span className="text-[14px] text-[#484f58]">— asignada en la ficha del proveedor</span>
                </p>
              </div>
            ) : form.medio !== 'efectivo' && cuentasBancarias.length > 0 && (
              <Select label="Cuenta bancaria" value={form.cuenta_bancaria_id === '' ? '' : String(form.cuenta_bancaria_id)}
                onChange={e => setForm(f => ({ ...f, cuenta_bancaria_id: e.target.value === '' ? '' : Number(e.target.value) }))}>
                <SelectOption value="">— Sin especificar —</SelectOption>
                {cuentasBancarias.map(c => <SelectOption key={c.id} value={String(c.id)}>{c.alias}</SelectOption>)}
              </Select>
            )}
            {error && (
              <div className="rounded-md border border-[#f85149]/40 bg-[#f85149]/10 px-4 py-3 text-[15px] text-[#f85149]">
                {error}
              </div>
            )}
          </div>
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">Cancelar</Button></DialogClose>
            <Button size="sm" variant="primary" onClick={handlePagar} disabled={saving}>
              {saving ? 'Registrando…' : 'Registrar pago'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── AsignarPagoBtn ────────────────────────────────────────────

function AsignarPagoBtn({ pago, onDone }: { pago: PagoListItem; onDone: () => void }) {
  const { activoId } = useTitular();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [gastosPendientes, setGastosPendientes] = useState<GastoListItem[]>([]);
  const [asignaciones, setAsignaciones] = useState<PagoAsignacionItem[]>([]);
  const [gastoId, setGastoId] = useState('');
  const [importeEuros, setImporteEuros] = useState('');
  const [fecha, setFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openDialog() {
    setOpen(true);
    setLoading(true);
    setError(null);
    try {
      const [gastos, asigs] = await Promise.all([
        apiGas.listar(activoId),
        api.asignaciones(pago.id),
      ]);
      setGastosPendientes(gastos.filter(g => g.estado === 'registrado' && g.pendiente > 0));
      setAsignaciones(asigs);
      setGastoId('');
      setImporteEuros('');
      setFecha(new Date().toISOString().slice(0, 10));
    } catch (e: any) {
      setError(e?.mensaje ?? String(e));
    } finally { setLoading(false); }
  }

  function onPickGasto(id: string) {
    setGastoId(id);
    const g = gastosPendientes.find(x => String(x.id) === id);
    if (g) {
      const sugerido = Math.min(g.pendiente, pago.pendiente);
      setImporteEuros((sugerido / 100).toFixed(2));
    }
  }

  async function handleAsignar() {
    if (!gastoId) return;
    setSaving(true);
    setError(null);
    try {
      await api.asignar({
        pago_id: pago.id,
        gasto_id: Number(gastoId),
        importe: Math.round(parseFloat(importeEuros || '0') * 100),
        fecha,
      });
      await openDialog();
      onDone();
    } catch (e: any) {
      setError(e?.mensaje ?? String(e));
    } finally { setSaving(false); }
  }

  async function handleAnularAsignacion(a: PagoAsignacionItem) {
    const ok = await confirm('¿Anular esta asignación? El importe volverá a estar disponible en el pago.', { title: 'Anular asignación', kind: 'warning' });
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
      <button onClick={openDialog} title="Asignar a gasto" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#58a6ff]/10 hover:text-[#58a6ff]">
        <Link2 size={15} />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={`Asignar pago ${pago.codigo}`} description={`Importe total ${eur(pago.importe)} · pendiente ${eur(pago.pendiente)}`} className="max-w-xl">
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
                          <span className="text-[#8b949e] truncate">{a.gasto_descripcion ?? '—'}</span>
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

              {pago.pendiente > 0 ? (
                <div className="flex flex-col gap-3 rounded-md border border-[#30363d] p-3">
                  <Select label="Gasto pendiente" value={gastoId} onChange={e => onPickGasto(e.target.value)}>
                    <option value="">— Selecciona gasto —</option>
                    {gastosPendientes.map(g => (
                      <SelectOption key={g.id} value={String(g.id)}>
                        {g.codigo} — {g.descripcion ?? g.numero_documento ?? '—'} · pendiente {eur(g.pendiente)}
                      </SelectOption>
                    ))}
                  </Select>
                  <div className="grid grid-cols-2 gap-4">
                    <MoneyInput label="Importe a asignar (€)" value={importeEuros}
                      onChange={setImporteEuros} />
                    <Input label="Fecha" type="date" value={fecha} onChange={e => setFecha(e.target.value)} />
                  </div>
                  <Button size="sm" variant="primary" onClick={handleAsignar} disabled={!gastoId || saving} className="self-end">
                    {saving ? 'Asignando…' : 'Asignar'}
                  </Button>
                </div>
              ) : (
                <p className="text-[15px] text-[#3fb950]">Este pago ya está completamente asignado.</p>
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

function EmptyState({ hasItems, onNew }: { hasItems: boolean; onNew: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <ArrowUpCircle size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[16px] font-medium text-[#8b949e]">{hasItems ? 'Sin resultados' : 'Sin pagos todavía'}</p>
        <p className="text-[15px] text-[#484f58] mt-1">{hasItems ? 'Prueba a cambiar la búsqueda' : 'Registra los pagos realizados a proveedores'}</p>
      </div>
      {!hasItems && <Button size="sm" variant="primary" onClick={onNew}><Plus size={15} /> Registrar pago</Button>}
    </div>
  );
}
