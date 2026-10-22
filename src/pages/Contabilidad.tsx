import { useEffect, useState, useCallback, Fragment } from 'react';
import { Plus, Trash2, Download, ChevronDown, ChevronUp, Ban, PencilLine, Archive, Minus } from 'lucide-react';
import { save as saveDialog } from '@tauri-apps/plugin-dialog';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, MoneyInput } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { confirm, message } from '@/components/ui/confirm-dialog';
import {
  contabilidad as api,
  type CuentaContableItem, type AsientoListItem, type AsientoDetalle, type ApunteExtractoItem, type RolFiscal,
} from '@/api';
import { useTitular } from '@/context/TitularContext';
import { eur, fDate } from '@/lib/utils';

const ROL_FISCAL_LABEL: Record<RolFiscal, string> = {
  iva_repercutido:      'IVA repercutido (303)',
  iva_soportado:        'IVA soportado (303)',
  retencion_practicada: 'Retención practicada (111)',
  retencion_soportada:  'Retención soportada (115)',
};

const ORIGEN_LABEL: Record<string, string> = {
  manual: 'Manual', factura: 'Factura', gasto: 'Gasto', cobro: 'Cobro', pago: 'Pago', reversa: 'Reversa',
};
const ESTADO_VARIANT: Record<string, 'ok' | 'warn' | 'default' | 'muted' | 'danger'> = {
  borrador: 'warn', confirmado: 'ok', anulado: 'danger',
};
const ESTADO_LABEL: Record<string, string> = {
  borrador: 'Borrador', confirmado: 'Confirmado', anulado: 'Anulado',
};

// ── Página ────────────────────────────────────────────────────

export function ContabilidadPage() {
  const { activoId, activo } = useTitular();
  const [tab, setTab] = useState<'diario' | 'plan' | 'nuevo'>('diario');

  if (!activoId || !activo) {
    return (
      <>
        <PageHeader title="Contabilidad" />
        <div className="flex-1 flex items-center justify-center text-[16px] text-[#484f58]">
          Selecciona un titular para ver su contabilidad.
        </div>
      </>
    );
  }

  if (!activo.contabilidad_activa) {
    return (
      <>
        <PageHeader title="Contabilidad" />
        <div className="flex-1 flex items-center justify-center text-center text-[16px] text-[#484f58] px-8">
          La contabilidad no está activada para "{activo.nombre}".<br />
          Actívala desde su ficha en Titulares.
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Contabilidad" subtitle={activo.nombre} />
      <div className="flex gap-8 border-b border-[#30363d]" style={{ paddingLeft: '32px', paddingTop: '14px' }}>
        {([['diario', 'Libro diario'], ['plan', 'Plan de cuentas'], ['nuevo', 'Nuevo asiento manual']] as const).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className="pb-3 text-[16px] font-medium transition-colors"
            style={{
              color: tab === id ? '#e6edf3' : '#8b949e',
              borderBottom: tab === id ? '2px solid #58a6ff' : '2px solid transparent',
              background: 'transparent',
              letterSpacing: '0.01em',
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto">
        {tab === 'diario' && <LibroDiarioTab titularId={activoId} />}
        {tab === 'plan' && <PlanCuentasTab titularId={activoId} />}
        {tab === 'nuevo' && <NuevoAsientoTab titularId={activoId} onCreado={() => setTab('diario')} />}
      </div>
    </>
  );
}

// ── Libro diario ──────────────────────────────────────────────

function LibroDiarioTab({ titularId }: { titularId: number }) {
  const [items, setItems]         = useState<AsientoListItem[]>([]);
  const [loading, setLoading]     = useState(true);
  const [desde, setDesde]         = useState('');
  const [hasta, setHasta]         = useState('');
  const [origen, setOrigen]       = useState('');
  const [estado, setEstado]       = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [detalle, setDetalle]     = useState<AsientoDetalle | null>(null);
  const [exportando, setExportando] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await api.listarAsientos({
        titularId, desde: desde || undefined, hasta: hasta || undefined,
        origen: origen || undefined, estado: estado || undefined,
      }));
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [titularId, desde, hasta, origen, estado]);

  useEffect(() => { load(); }, [load]);

  async function toggleExpand(a: AsientoListItem) {
    if (expandedId === a.id) { setExpandedId(null); setDetalle(null); return; }
    setExpandedId(a.id);
    try { setDetalle(await api.obtenerAsiento(a.id)); }
    catch (e) { console.error(e); }
  }

  async function handleAnular(a: AsientoListItem) {
    const ok = await confirm(
      `¿Anular el asiento nº ${a.numero ?? a.id}? Se generará un asiento de reversa, sin borrar el original.`,
      { title: 'Anular asiento', kind: 'warning' },
    );
    if (!ok) return;
    try {
      await api.anular(a.id);
      if (expandedId === a.id) { setExpandedId(null); setDetalle(null); }
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo anular', kind: 'error' });
    }
  }

  async function handleEliminarManual(a: AsientoListItem) {
    const esBorrador = a.estado === 'borrador';
    const ok = await confirm(
      esBorrador
        ? '¿Eliminar este asiento en borrador? Todavía no tiene efecto contable.'
        : `¿Eliminar definitivamente el asiento nº ${a.numero ?? a.id}? Se borrará por completo (y su reversa, si la tenía), sin dejar rastro. Puede dejar un hueco en la numeración.`,
      { title: 'Eliminar asiento', kind: 'warning' },
    );
    if (!ok) return;
    try {
      await api.eliminarManual(a.id);
      if (expandedId === a.id) { setExpandedId(null); setDetalle(null); }
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo eliminar', kind: 'error' });
    }
  }

  async function handleExportar() {
    const ruta = await saveDialog({
      title: 'Exportar libro diario',
      filters: [{ name: 'CSV', extensions: ['csv'] }],
      defaultPath: `libro_diario_${new Date().toISOString().slice(0, 10)}.csv`,
    });
    if (!ruta) return;
    setExportando(true);
    try {
      const n = await api.exportarLibroDiario(titularId, ruta, desde || undefined, hasta || undefined);
      await message(`Se han exportado ${n} línea${n !== 1 ? 's' : ''} a:\n${ruta}`, { title: 'Exportación completada', kind: 'info' });
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo exportar', kind: 'error' });
    } finally { setExportando(false); }
  }

  return (
    <div className="flex flex-col gap-4 py-6" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
      <div className="flex items-end gap-3 flex-wrap">
        <Input label="Desde" type="date" value={desde} onChange={e => setDesde(e.target.value)} />
        <Input label="Hasta" type="date" value={hasta} onChange={e => setHasta(e.target.value)} />
        <Select label="Origen" value={origen} onChange={e => setOrigen(e.target.value)}>
          <SelectOption value="">Todos</SelectOption>
          <SelectOption value="manual">Manual</SelectOption>
          <SelectOption value="factura">Factura</SelectOption>
          <SelectOption value="gasto">Gasto</SelectOption>
          <SelectOption value="cobro">Cobro</SelectOption>
          <SelectOption value="pago">Pago</SelectOption>
          <SelectOption value="reversa">Reversa</SelectOption>
        </Select>
        <Select label="Estado" value={estado} onChange={e => setEstado(e.target.value)}>
          <SelectOption value="">Todos</SelectOption>
          <SelectOption value="borrador">Borrador</SelectOption>
          <SelectOption value="confirmado">Confirmado</SelectOption>
          <SelectOption value="anulado">Anulado</SelectOption>
        </Select>
        <Button size="sm" variant="secondary" onClick={handleExportar} disabled={exportando} className="ml-auto">
          <Download size={15} /> {exportando ? 'Exportando…' : 'Exportar CSV'}
        </Button>
      </div>

      {loading ? (
        <div className="py-8 text-center text-[16px] text-[#484f58]">Cargando…</div>
      ) : items.length === 0 ? (
        <div className="py-8 text-center text-[16px] text-[#484f58]">No hay asientos con estos filtros.</div>
      ) : (
        <table className="w-full text-[15px]">
          <thead>
            <tr className="border-b border-[#30363d] text-left">
              <th className="px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Fecha</th>
              <th className="px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Nº</th>
              <th className="px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Concepto</th>
              <th className="px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Origen</th>
              <th className="px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Debe</th>
              <th className="px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Haber</th>
              <th className="px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Estado</th>
              <th className="px-3 py-2 w-24"></th>
            </tr>
          </thead>
          <tbody>
            {items.map(a => (
              <Fragment key={a.id}>
                <tr className="border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                  <td className="px-3 py-2">{fDate(a.fecha)}</td>
                  <td className="px-3 py-2 font-mono text-[#8b949e]">{a.numero ?? '—'}</td>
                  <td className="px-3 py-2">
                    <button onClick={() => toggleExpand(a)} className="text-left text-[#e6edf3] hover:underline">{a.concepto}</button>
                  </td>
                  <td className="px-3 py-2"><Badge variant="muted">{ORIGEN_LABEL[a.origen] ?? a.origen}</Badge></td>
                  <td className="px-3 py-2 text-right tabular-nums">{eur(a.total_debe)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{eur(a.total_haber)}</td>
                  <td className="px-3 py-2"><Badge variant={ESTADO_VARIANT[a.estado] ?? 'muted'}>{ESTADO_LABEL[a.estado] ?? a.estado}</Badge></td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      <button onClick={() => toggleExpand(a)} className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d]">
                        {expandedId === a.id ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                      {a.estado === 'confirmado' && (
                        <button onClick={() => handleAnular(a)} title="Anular (genera una reversa)" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                          <Ban size={14} />
                        </button>
                      )}
                      {a.origen === 'manual' && (
                        <button onClick={() => handleEliminarManual(a)} title="Eliminar definitivamente" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                {expandedId === a.id && detalle && detalle.id === a.id && (
                  <tr className="border-b border-[#21262d] bg-[#0d1117]">
                    <td colSpan={8} className="px-3 py-3">
                      {detalle.motivo_anulacion && (
                        <p className="text-[14px] text-[#f85149] mb-2">Motivo de anulación: {detalle.motivo_anulacion}</p>
                      )}
                      <table className="w-full text-[14px]">
                        <thead>
                          <tr className="text-left text-[#484f58]">
                            <th className="py-1 pr-3">Cuenta</th>
                            <th className="py-1 pr-3">Concepto</th>
                            <th className="py-1 pr-3 text-right">Debe</th>
                            <th className="py-1 text-right">Haber</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detalle.apuntes.map(ap => (
                            <tr key={ap.id}>
                              <td className="py-1 pr-3 font-mono text-[#e6edf3]">{ap.cuenta_codigo} — {ap.cuenta_nombre}</td>
                              <td className="py-1 pr-3 text-[#8b949e]">{ap.concepto_linea ?? '—'}</td>
                              <td className="py-1 pr-3 text-right tabular-nums">{ap.debe > 0 ? eur(ap.debe) : ''}</td>
                              <td className="py-1 text-right tabular-nums">{ap.haber > 0 ? eur(ap.haber) : ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ── Plan de cuentas ───────────────────────────────────────────

interface CuentaNode extends CuentaContableItem { hijos: CuentaNode[] }

/** Agrupa por código: una cuenta es "hija" de la cuenta ya existente cuyo
 * código es el prefijo propio más largo del suyo (p. ej. "4300001" cuelga
 * de "430" si existe; si no hay ningún prefijo, queda en la raíz). */
function construirArbol(items: CuentaContableItem[]): CuentaNode[] {
  const ordenado = [...items].sort((a, b) => a.codigo.localeCompare(b.codigo));
  const nodos: CuentaNode[] = ordenado.map(c => ({ ...c, hijos: [] }));
  const raiz: CuentaNode[] = [];
  for (const nodo of nodos) {
    let padre: CuentaNode | null = null;
    for (const candidato of nodos) {
      if (candidato === nodo) continue;
      if (candidato.codigo.length < nodo.codigo.length && nodo.codigo.startsWith(candidato.codigo)) {
        if (!padre || candidato.codigo.length > padre.codigo.length) padre = candidato;
      }
    }
    (padre ? padre.hijos : raiz).push(nodo);
  }
  return raiz;
}

function filasVisibles(nodos: CuentaNode[], depth: number, expandidos: Set<number>): { nodo: CuentaNode; depth: number }[] {
  let resultado: { nodo: CuentaNode; depth: number }[] = [];
  for (const nodo of nodos) {
    resultado.push({ nodo, depth });
    if (nodo.hijos.length > 0 && expandidos.has(nodo.id)) {
      resultado = resultado.concat(filasVisibles(nodo.hijos, depth + 1, expandidos));
    }
  }
  return resultado;
}

function PlanCuentasTab({ titularId }: { titularId: number }) {
  const [items, setItems]       = useState<CuentaContableItem[]>([]);
  const [loading, setLoading]   = useState(true);
  const [expandidos, setExpandidos] = useState<Set<number>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing]   = useState<CuentaContableItem | null>(null);
  const [form, setForm]         = useState({ codigo: '', nombre: '', naturaleza: 'deudora' as 'deudora' | 'acreedora', grupo: '6', rol_fiscal: '' as '' | RolFiscal });
  const [saving, setSaving]     = useState(false);
  const [extracto, setExtracto] = useState<CuentaContableItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await api.listarPlanCuentas(titularId, true)); }
    catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [titularId]);

  useEffect(() => { load(); }, [load]);

  function toggleExpandido(id: number) {
    setExpandidos(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
  }

  function openNew() {
    setEditing(null);
    setForm({ codigo: '', nombre: '', naturaleza: 'deudora', grupo: '6', rol_fiscal: '' });
    setDialogOpen(true);
  }
  function openEdit(c: CuentaContableItem) {
    setEditing(c);
    setForm({ codigo: c.codigo, nombre: c.nombre, naturaleza: c.naturaleza, grupo: String(c.grupo), rol_fiscal: c.rol_fiscal ?? '' });
    setDialogOpen(true);
  }

  async function handleGuardar() {
    if (!form.codigo.trim() || !form.nombre.trim()) return;
    setSaving(true);
    try {
      const data = {
        codigo: form.codigo.trim(), nombre: form.nombre.trim(), naturaleza: form.naturaleza,
        grupo: Number(form.grupo), rol_fiscal: form.rol_fiscal || null,
      };
      if (editing) await api.actualizarCuenta(editing.id, data);
      else await api.crearCuenta(titularId, data);
      setDialogOpen(false);
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar', kind: 'error' });
    } finally { setSaving(false); }
  }

  async function handleArchivar(c: CuentaContableItem) {
    const ok = await confirm(`¿Archivar la cuenta ${c.codigo} — ${c.nombre}?`, { title: 'Archivar cuenta', kind: 'warning' });
    if (!ok) return;
    try { await api.archivarCuenta(c.id); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo archivar', kind: 'error' }); }
  }

  async function handleEliminar(c: CuentaContableItem) {
    const ok = await confirm(`¿Eliminar definitivamente la cuenta ${c.codigo} — ${c.nombre}?`, { title: 'Eliminar cuenta', kind: 'warning' });
    if (!ok) return;
    try { await api.eliminarCuenta(c.id); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se puede eliminar', kind: 'error' }); }
  }

  const filas = filasVisibles(construirArbol(items), 0, expandidos);

  return (
    <div className="flex flex-col gap-4 py-6" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
      <Button size="sm" variant="secondary" onClick={openNew} className="self-start">
        <Plus size={15} /> Nueva cuenta
      </Button>

      {loading ? (
        <div className="py-8 text-center text-[16px] text-[#484f58]">Cargando…</div>
      ) : (
        <table className="w-full text-[15px]">
          <thead>
            <tr className="border-b border-[#30363d] text-left">
              <th className="px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Código</th>
              <th className="px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Nombre</th>
              <th className="px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Naturaleza</th>
              <th className="px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Rol fiscal</th>
              <th className="px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Estado</th>
              <th className="px-3 py-2 w-24"></th>
            </tr>
          </thead>
          <tbody>
            {filas.map(({ nodo: c, depth }) => (
              <tr key={c.id} className="border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                <td className="px-3 py-2 font-mono text-[#8b949e]">
                  <div className="flex items-center gap-1.5" style={{ paddingLeft: `${depth * 20}px` }}>
                    {c.hijos.length > 0 ? (
                      <button onClick={() => toggleExpandido(c.id)} className="flex h-5 w-5 items-center justify-center rounded text-[#8b949e] hover:bg-[#30363d]">
                        {expandidos.has(c.id) ? <Minus size={12} /> : <Plus size={12} />}
                      </button>
                    ) : <span className="inline-block" style={{ width: '20px' }} />}
                    {c.codigo}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <button onClick={() => setExtracto(c)} className="text-left text-[#e6edf3] hover:underline" title="Ver extracto de la cuenta">
                    {c.nombre}
                  </button>
                </td>
                <td className="px-3 py-2 text-[#8b949e]">{c.naturaleza === 'deudora' ? 'Deudora' : 'Acreedora'}</td>
                <td className="px-3 py-2">{c.rol_fiscal ? <Badge variant="default">{ROL_FISCAL_LABEL[c.rol_fiscal]}</Badge> : <span className="text-[#484f58]">—</span>}</td>
                <td className="px-3 py-2"><Badge variant={c.activa ? 'ok' : 'muted'}>{c.activa ? 'Activa' : 'Archivada'}</Badge></td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-1">
                    <button onClick={() => openEdit(c)} title="Editar" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]">
                      <PencilLine size={14} />
                    </button>
                    {c.activa && (
                      <button onClick={() => handleArchivar(c)} title="Archivar" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                        <Archive size={14} />
                      </button>
                    )}
                    <button onClick={() => handleEliminar(c)} title="Eliminar definitivamente" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent title={editing ? 'Editar cuenta' : 'Nueva cuenta'} className="max-w-md">
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Input label="Código" value={form.codigo} onChange={e => setForm(f => ({ ...f, codigo: e.target.value }))} placeholder="430" />
              <Select label="Grupo" value={form.grupo} onChange={e => setForm(f => ({ ...f, grupo: e.target.value }))}>
                {[1, 2, 3, 4, 5, 6, 7].map(g => <SelectOption key={g} value={String(g)}>{g}</SelectOption>)}
              </Select>
            </div>
            <Input label="Nombre" value={form.nombre} onChange={e => setForm(f => ({ ...f, nombre: e.target.value }))} placeholder="Clientes" />
            <Select label="Naturaleza" value={form.naturaleza} onChange={e => setForm(f => ({ ...f, naturaleza: e.target.value as 'deudora' | 'acreedora' }))}>
              <SelectOption value="deudora">Deudora</SelectOption>
              <SelectOption value="acreedora">Acreedora</SelectOption>
            </Select>
            <Select label="Rol fiscal (para los modelos 111/303/115)" value={form.rol_fiscal} onChange={e => setForm(f => ({ ...f, rol_fiscal: e.target.value as '' | RolFiscal }))}>
              <SelectOption value="">Ninguno</SelectOption>
              <SelectOption value="iva_repercutido">IVA repercutido (303)</SelectOption>
              <SelectOption value="iva_soportado">IVA soportado (303)</SelectOption>
              <SelectOption value="retencion_practicada">Retención practicada a proveedores (111)</SelectOption>
              <SelectOption value="retencion_soportada">Retención soportada de alquiler (115)</SelectOption>
            </Select>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">Cancelar</Button></DialogClose>
            <Button size="sm" variant="primary" onClick={handleGuardar} disabled={saving}>
              {saving ? 'Guardando…' : 'Guardar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {extracto && <ExtractoCuentaDialog cuenta={extracto} onClose={() => setExtracto(null)} />}
    </div>
  );
}

// ── Extracto de cuenta ────────────────────────────────────────

function ExtractoCuentaDialog({ cuenta, onClose }: { cuenta: CuentaContableItem; onClose: () => void }) {
  const [items, setItems]   = useState<ApunteExtractoItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let activo = true;
    setLoading(true);
    api.extractoCuenta(cuenta.id)
      .then(r => { if (activo) setItems(r); })
      .catch(console.error)
      .finally(() => { if (activo) setLoading(false); });
    return () => { activo = false; };
  }, [cuenta.id]);

  let saldoAcumulado = 0;
  const filas = items.map(it => {
    saldoAcumulado += it.debe - it.haber;
    return { ...it, saldo: saldoAcumulado };
  });
  const totalDebe  = items.reduce((s, i) => s + i.debe, 0);
  const totalHaber = items.reduce((s, i) => s + i.haber, 0);

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent title={`Extracto — ${cuenta.codigo} ${cuenta.nombre}`} description="Saldo acumulado: Debe positivo, Haber negativo" className="max-w-2xl">
        {loading ? (
          <div className="py-8 text-center text-[16px] text-[#484f58]">Cargando…</div>
        ) : items.length === 0 ? (
          <div className="py-8 text-center text-[16px] text-[#484f58]">Sin movimientos en esta cuenta.</div>
        ) : (
          <table className="w-full text-[14px]">
            <thead>
              <tr className="border-b border-[#30363d] text-left text-[#484f58]">
                <th className="py-1.5 pr-3">Fecha</th>
                <th className="py-1.5 pr-3">Nº</th>
                <th className="py-1.5 pr-3">Concepto</th>
                <th className="py-1.5 pr-3 text-right">Debe</th>
                <th className="py-1.5 pr-3 text-right">Haber</th>
                <th className="py-1.5 text-right">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f, idx) => (
                <tr key={idx} className="border-b border-[#21262d]">
                  <td className="py-1.5 pr-3">{fDate(f.fecha)}</td>
                  <td className="py-1.5 pr-3 font-mono text-[#8b949e]">
                    {f.numero ?? '—'}{f.estado === 'anulado' && <span className="text-[#f85149]"> (anulado)</span>}
                  </td>
                  <td className="py-1.5 pr-3 text-[#8b949e]">{f.concepto}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{f.debe > 0 ? eur(f.debe) : ''}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{f.haber > 0 ? eur(f.haber) : ''}</td>
                  <td className="py-1.5 text-right tabular-nums font-medium text-[#e6edf3]">{eur(f.saldo)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-[#30363d] font-medium text-[#e6edf3]">
                <td colSpan={3} className="py-2 pr-3 text-right">Totales</td>
                <td className="py-2 pr-3 text-right tabular-nums">{eur(totalDebe)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{eur(totalHaber)}</td>
                <td className="py-2 text-right tabular-nums">{eur(saldoAcumulado)}</td>
              </tr>
            </tfoot>
          </table>
        )}
        <DialogFooter>
          <DialogClose asChild><Button size="sm" variant="secondary">Cerrar</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Nuevo asiento manual ──────────────────────────────────────

interface LineaForm {
  cuenta_id:      number | '';
  lado:           'debe' | 'haber';
  importe_euros:  string;
  concepto_linea: string;
}

function lineaVacia(lado: 'debe' | 'haber'): LineaForm {
  return { cuenta_id: '', lado, importe_euros: '', concepto_linea: '' };
}

function NuevoAsientoTab({ titularId, onCreado }: { titularId: number; onCreado: () => void }) {
  const [cuentas, setCuentas] = useState<CuentaContableItem[]>([]);
  const [fecha, setFecha]     = useState(new Date().toISOString().slice(0, 10));
  const [concepto, setConcepto] = useState('');
  const [lineas, setLineas]   = useState<LineaForm[]>([lineaVacia('debe'), lineaVacia('haber')]);
  const [saving, setSaving]   = useState(false);

  useEffect(() => { api.listarPlanCuentas(titularId).then(setCuentas).catch(() => {}); }, [titularId]);

  function actualizarLinea(idx: number, patch: Partial<LineaForm>) {
    setLineas(ls => ls.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }
  function addLinea() { setLineas(ls => [...ls, lineaVacia('debe')]); }
  function quitarLinea(idx: number) { setLineas(ls => ls.filter((_, i) => i !== idx)); }

  const importeCentimos = (l: LineaForm) => Math.round((parseFloat(l.importe_euros || '0') || 0) * 100);
  const totalDebe  = lineas.reduce((s, l) => s + (l.lado === 'debe' ? importeCentimos(l) : 0), 0);
  const totalHaber = lineas.reduce((s, l) => s + (l.lado === 'haber' ? importeCentimos(l) : 0), 0);
  const lineasValidas = lineas.filter(l => l.cuenta_id !== '' && importeCentimos(l) > 0);
  const cuadra = totalDebe === totalHaber && totalDebe > 0 && lineasValidas.length >= 2;

  async function handleCrear() {
    if (!concepto.trim() || !cuadra) return;
    setSaving(true);
    try {
      const asiento = await api.crearAsiento({ titular_id: titularId, fecha, concepto: concepto.trim() });
      for (const l of lineasValidas) {
        const importe = importeCentimos(l);
        await api.agregarApunte(asiento.id, {
          cuenta_id: Number(l.cuenta_id),
          debe:  l.lado === 'debe'  ? importe : 0,
          haber: l.lado === 'haber' ? importe : 0,
          concepto_linea: l.concepto_linea.trim() || null,
        });
      }
      await api.confirmar(asiento.id);
      setConcepto('');
      setLineas([lineaVacia('debe'), lineaVacia('haber')]);
      onCreado();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo crear el asiento', kind: 'error' });
    } finally { setSaving(false); }
  }

  return (
    <div className="flex flex-col gap-4 py-6 max-w-4xl" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
      <div className="grid grid-cols-2 gap-3">
        <Input label="Fecha" type="date" value={fecha} onChange={e => setFecha(e.target.value)} />
        <Input label="Concepto" value={concepto} onChange={e => setConcepto(e.target.value)} placeholder="Descripción del asiento" />
      </div>

      <div className="flex flex-col gap-2">
        {lineas.map((l, idx) => (
          <div key={idx} className="grid items-end gap-2" style={{ gridTemplateColumns: '2fr 100px 140px 1.5fr 40px' }}>
            <Select label={idx === 0 ? 'Cuenta' : undefined} value={l.cuenta_id === '' ? '' : String(l.cuenta_id)}
              onChange={e => actualizarLinea(idx, { cuenta_id: e.target.value === '' ? '' : Number(e.target.value) })}>
              <SelectOption value="">— Selecciona —</SelectOption>
              {cuentas.map(c => <SelectOption key={c.id} value={String(c.id)}>{c.codigo} — {c.nombre}</SelectOption>)}
            </Select>
            <Select label={idx === 0 ? 'Lado' : undefined} value={l.lado} onChange={e => actualizarLinea(idx, { lado: e.target.value as 'debe' | 'haber' })}>
              <SelectOption value="debe">Debe</SelectOption>
              <SelectOption value="haber">Haber</SelectOption>
            </Select>
            <MoneyInput label={idx === 0 ? 'Importe (€)' : undefined} value={l.importe_euros} onChange={v => actualizarLinea(idx, { importe_euros: v })} />
            <Input label={idx === 0 ? 'Concepto de línea' : undefined} value={l.concepto_linea} onChange={e => actualizarLinea(idx, { concepto_linea: e.target.value })} placeholder="Opcional" />
            <button onClick={() => quitarLinea(idx)} disabled={lineas.length <= 2} title="Quitar línea"
              className="flex h-9 w-9 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149] disabled:opacity-30">
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <Button size="sm" variant="secondary" onClick={addLinea} className="self-start">
        <Plus size={15} /> Añadir línea
      </Button>

      <div className="flex items-center justify-between rounded-md border border-[#30363d] px-4 py-3">
        <span className="text-[15px] text-[#8b949e]">Debe: <span className="text-[#e6edf3] font-medium">{eur(totalDebe)}</span></span>
        <span className="text-[15px] text-[#8b949e]">Haber: <span className="text-[#e6edf3] font-medium">{eur(totalHaber)}</span></span>
        <Badge variant={cuadra ? 'ok' : 'warn'}>{cuadra ? 'Cuadra' : 'No cuadra'}</Badge>
      </div>

      <Button size="sm" variant="primary" onClick={handleCrear} disabled={saving || !cuadra || !concepto.trim()} className="self-end">
        {saving ? 'Creando…' : 'Crear y confirmar asiento'}
      </Button>
    </div>
  );
}
