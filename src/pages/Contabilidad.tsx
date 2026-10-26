import { useEffect, useState, useCallback, useRef, forwardRef, useImperativeHandle, Fragment } from 'react';
import { Plus, Trash2, Download, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Ban, PencilLine, Archive, ArchiveRestore, Minus, BookOpen, BookText, ListTree, FilePlus2 } from 'lucide-react';
import { save as saveDialog } from '@tauri-apps/plugin-dialog';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { confirm, message } from '@/components/ui/confirm-dialog';
import {
  contabilidad as api,
  type CuentaContableItem, type AsientoListItem, type AsientoConLineas, type AsientoDetalle, type ApunteExtractoItem, type RolFiscal, type VecinosAsiento,
} from '@/api';
import { useTitular } from '@/context/TitularContext';
import { useSort } from '@/hooks/useSort';
import { SortTh } from '@/components/ui/SortTh';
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

const SECCIONES = [
  {
    id: 'diario', icono: BookText, titulo: 'Libro diario',
    descripcion: 'Todos los asientos: filtra por fecha, origen o estado, corrige la fecha/concepto, anula o elimina.',
  },
  {
    id: 'plan', icono: ListTree, titulo: 'Plan contable',
    descripcion: 'Cuentas del titular: crear, editar, archivar/restaurar o eliminar.',
  },
  {
    id: 'mayor', icono: BookOpen, titulo: 'Libro mayor',
    descripcion: 'Movimientos y saldo acumulado de una cuenta concreta, con exportación a PDF.',
  },
  {
    id: 'nuevo', icono: FilePlus2, titulo: 'Asiento manual',
    descripcion: 'Registra un apunte que no viene de una factura, gasto, cobro o pago.',
  },
] as const satisfies readonly { id: string; icono: typeof BookText; titulo: string; descripcion: string }[];

type Seccion = typeof SECCIONES[number]['id'] | 'home';

export function ContabilidadPage() {
  const { activoId, activo } = useTitular();
  const [seccion, setSeccion] = useState<Seccion>('home');
  const [asientoNumeroInicial, setAsientoNumeroInicial] = useState<number | null>(null);
  const planCuentasRef = useRef<{ openNew: () => void }>(null);
  const [generandoPlanPdf, setGenerandoPlanPdf] = useState(false);

  function irAEditarAsiento(numero: number) {
    setAsientoNumeroInicial(numero);
    setSeccion('nuevo');
  }

  async function handleExportarPlanPdf() {
    if (!activoId) return;
    setGenerandoPlanPdf(true);
    try {
      await api.exportarPlanCuentasPdf(activoId, true);
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo generar el PDF', kind: 'error' });
    } finally { setGenerandoPlanPdf(false); }
  }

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

  if (seccion === 'home') {
    return (
      <>
        <PageHeader title="Contabilidad" subtitle={activo.nombre} />
        <div className="flex-1 overflow-y-auto" style={{ paddingLeft: '32px', paddingRight: '27px', paddingTop: '28px', paddingBottom: '24px' }}>
          <div className="grid grid-cols-2 gap-4 max-w-3xl">
            {SECCIONES.map(s => {
              const Icon = s.icono;
              return (
                <div
                  key={s.id}
                  onClick={() => setSeccion(s.id)}
                  className="flex gap-3 rounded-lg border border-[#30363d] bg-[#161b22] cursor-pointer select-none hover:border-[#58a6ff]/50 transition-colors"
                  style={{ padding: '16px' }}
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#21262d]">
                    <Icon size={17} className="text-[#58a6ff]" strokeWidth={1.5} />
                  </div>
                  <div>
                    <p className="text-[16px] font-medium text-[#e6edf3] leading-tight">{s.titulo}</p>
                    <p className="mt-0.5 text-[15px] text-[#484f58] leading-snug">{s.descripcion}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </>
    );
  }

  const actual = SECCIONES.find(s => s.id === seccion)!;

  return (
    <>
      <PageHeader title="Contabilidad" subtitle={activo.nombre} />
      <div className="flex items-center justify-between border-b border-[#30363d]" style={{ paddingLeft: '32px', paddingRight: '27px', paddingTop: '14px', paddingBottom: '12px' }}>
        <button onClick={() => setSeccion('home')} className="flex items-center gap-1.5 text-[16px] font-medium text-[#e6edf3] hover:text-[#58a6ff] transition-colors">
          <ChevronLeft size={17} /> {actual.titulo}
        </button>
        {seccion === 'plan' && (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={handleExportarPlanPdf} disabled={generandoPlanPdf}>
              <Download size={15} /> {generandoPlanPdf ? 'Generando…' : 'Generar PDF'}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => planCuentasRef.current?.openNew()}>
              <Plus size={15} /> Nueva cuenta
            </Button>
          </div>
        )}
      </div>
      <div className={seccion === 'diario' ? 'flex-1 flex flex-col overflow-hidden min-h-0' : 'flex-1 overflow-y-auto'}>
        {seccion === 'diario' && <LibroDiarioTab titularId={activoId} onEditarAsiento={irAEditarAsiento} />}
        {seccion === 'plan' && <PlanCuentasTab ref={planCuentasRef} titularId={activoId} />}
        {seccion === 'mayor' && <LibroMayorTab titularId={activoId} />}
        {seccion === 'nuevo' && <NuevoAsientoTab key={asientoNumeroInicial ?? 'nuevo'} titularId={activoId} onCreado={() => { setAsientoNumeroInicial(null); setSeccion('diario'); }} numeroInicial={asientoNumeroInicial} />}
      </div>
    </>
  );
}

// ── Libro diario ──────────────────────────────────────────────

function LibroDiarioTab({ titularId, onEditarAsiento }: { titularId: number; onEditarAsiento?: (numero: number) => void }) {
  const [itemsRaw, setItems]    = useState<AsientoConLineas[]>([]);
  const [loading, setLoading]   = useState(true);
  const [desde, setDesde]       = useState('');
  const [hasta, setHasta]       = useState('');
  const [origen, setOrigen]     = useState('');
  const [estado, setEstado]     = useState('');
  const [exportando, setExportando]         = useState(false);
  const [generandoPdf, setGenerandoPdf]     = useState(false);
  const [generandoPdfId, setGenerandoPdfId] = useState<number | null>(null);
  const { sorted: items, sortField, sortDir, onSort } = useSort(itemsRaw);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await api.listarAsientosConLineas({
        titularId, desde: desde || undefined, hasta: hasta || undefined,
        origen: origen || undefined, estado: estado || undefined,
      }));
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [titularId, desde, hasta, origen, estado]);

  useEffect(() => { load(); }, [load]);

  async function handleAnular(a: AsientoConLineas) {
    const ok = await confirm(
      `¿Anular el asiento nº ${a.numero ?? a.id}? Se generará un asiento de reversa, sin borrar el original.`,
      { title: 'Anular asiento', kind: 'warning' },
    );
    if (!ok) return;
    try { await api.anular(a.id); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo anular', kind: 'error' }); }
  }

  async function handleEliminarManual(a: AsientoConLineas) {
    const esBorrador = a.estado === 'borrador';
    const ok = await confirm(
      esBorrador
        ? '¿Eliminar este asiento en borrador? Todavía no tiene efecto contable.'
        : `¿Eliminar definitivamente el asiento nº ${a.numero ?? a.id}? Se borrará por completo, sin dejar rastro. Puede dejar un hueco en la numeración.`,
      { title: 'Eliminar asiento', kind: 'warning' },
    );
    if (!ok) return;
    try { await api.eliminarManual(a.id); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo eliminar', kind: 'error' }); }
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

  async function handleExportarPdf() {
    setGenerandoPdf(true);
    try { await api.exportarLibroDiarioPdf(titularId, items, desde || undefined, hasta || undefined); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo generar el PDF', kind: 'error' }); }
    finally { setGenerandoPdf(false); }
  }

  async function handlePdfAsiento(id: number) {
    setGenerandoPdfId(id);
    try { await api.exportarAsientoPdf(id); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo generar el PDF', kind: 'error' }); }
    finally { setGenerandoPdfId(null); }
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Filtros */}
      <div className="flex items-end gap-3 flex-wrap shrink-0" style={{ paddingLeft: '32px', paddingRight: '27px', paddingTop: '24px', paddingBottom: '16px' }}>
        <Input label="Desde" type="date" value={desde} onChange={e => setDesde(e.target.value)} />
        <Input label="Hasta" type="date" value={hasta} onChange={e => setHasta(e.target.value)} />
        <Select label="Origen" value={origen} onChange={e => setOrigen(e.target.value)} className="w-44">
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
        <Button size="sm" variant="primary" onClick={handleExportarPdf} disabled={generandoPdf || items.length === 0}>
          <Download size={15} /> {generandoPdf ? 'Generando…' : 'Generar PDF'}
        </Button>
      </div>

      {/* Tabla */}
      <div className="flex-1 overflow-y-auto min-h-0" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
        {loading ? (
          <div className="py-8 text-center text-[16px] text-[#484f58]">Cargando…</div>
        ) : items.length === 0 ? (
          <div className="py-8 text-center text-[16px] text-[#484f58]">No hay asientos con estos filtros.</div>
        ) : (
          <table className="w-full text-[14px]">
            <thead>
              <tr className="border-b border-[#30363d] text-left">
                <SortTh label="Fecha" sortKey="fecha" current={sortField} dir={sortDir} onSort={onSort}
                  className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] w-28" />
                <SortTh label="Nº" sortKey="numero" current={sortField} dir={sortDir} onSort={onSort}
                  className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] w-14" />
                <th className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Cuenta</th>
                <th className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Concepto</th>
                <th className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] text-right w-28">Debe</th>
                <th className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] text-right w-28">Haber</th>
                <th className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 w-28"></th>
              </tr>
            </thead>
            <tbody>
              {items.map(a => (
                <Fragment key={a.id}>
                  {/* Fila cabecera del asiento */}
                  <tr className="border-t-2 border-[#30363d] bg-[#161b22]">
                    <td className="px-3 py-1.5 text-[#e6edf3] font-medium">{fDate(a.fecha)}</td>
                    <td className="px-3 py-1.5 font-mono text-[#8b949e]">{a.numero ?? '—'}</td>
                    <td colSpan={2} className="px-3 py-1.5 text-[#e6edf3] font-medium">
                      {a.concepto}
                      <Badge variant="muted" className="ml-2 text-[12px]">{ORIGEN_LABEL[a.origen] ?? a.origen}</Badge>
                      <Badge variant={ESTADO_VARIANT[a.estado] ?? 'muted'} className="ml-1 text-[12px]">{ESTADO_LABEL[a.estado] ?? a.estado}</Badge>
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[#8b949e]">{eur(a.total_debe)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[#8b949e]">{eur(a.total_haber)}</td>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => handlePdfAsiento(a.id)} disabled={generandoPdfId === a.id} title="PDF de este asiento"
                          className="flex h-6 w-6 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]">
                          <Download size={13} />
                        </button>
                        {a.numero != null && onEditarAsiento && (
                          <button onClick={() => onEditarAsiento(a.numero!)} title="Editar en Asiento manual"
                            className="flex h-6 w-6 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#58a6ff]">
                            <PencilLine size={13} />
                          </button>
                        )}
                        {a.estado === 'confirmado' && (
                          <button onClick={() => handleAnular(a)} title="Anular (genera una reversa)"
                            className="flex h-6 w-6 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                            <Ban size={13} />
                          </button>
                        )}
                        {a.origen === 'manual' && (
                          <button onClick={() => handleEliminarManual(a)} title="Eliminar definitivamente"
                            className="flex h-6 w-6 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {/* Filas de apuntes */}
                  {a.apuntes.map((ap, i) => (
                    <tr key={ap.id} className={`border-b border-[#1c2128] ${i === a.apuntes.length - 1 ? 'border-b-[#21262d]' : ''}`}>
                      <td className="px-3 py-1"></td>
                      <td className="px-3 py-1"></td>
                      <td className="px-3 py-1 font-mono text-[#8b949e]">{ap.cuenta_codigo} — {ap.cuenta_nombre}</td>
                      <td className="px-3 py-1 text-[#6e7681]">{ap.concepto_linea ?? ''}</td>
                      <td className="px-3 py-1 text-right tabular-nums text-[#e6edf3]">{ap.debe > 0 ? eur(ap.debe) : ''}</td>
                      <td className="px-3 py-1 text-right tabular-nums text-[#e6edf3]">{ap.haber > 0 ? eur(ap.haber) : ''}</td>
                      <td></td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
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

const PlanCuentasTab = forwardRef<{ openNew: () => void }, { titularId: number }>(function PlanCuentasTab({ titularId }, ref) {
  const [items, setItems]       = useState<CuentaContableItem[]>([]);
  const [loading, setLoading]   = useState(true);
  const [expandidos, setExpandidos] = useState<Set<number>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing]   = useState<CuentaContableItem | null>(null);
  const [form, setForm]         = useState({ codigo: '', nombre: '', naturaleza: 'deudora' as 'deudora' | 'acreedora', grupo: '6', rol_fiscal: '' as '' | RolFiscal });
  const [saving, setSaving]     = useState(false);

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
  useImperativeHandle(ref, () => ({ openNew }));

  function openEdit(c: CuentaContableItem) {
    setEditing(c);
    setForm({ codigo: c.codigo, nombre: c.nombre, naturaleza: c.naturaleza, grupo: String(c.grupo), rol_fiscal: c.rol_fiscal ?? '' });
    setDialogOpen(true);
  }

  async function handleGuardar() {
    const codigo = form.codigo.trim();
    if (!codigo || !form.nombre.trim()) return;
    if (!/^\d{1,8}$/.test(codigo)) {
      await message('El código de cuenta debe contener solo dígitos, con un máximo de 8.', { title: 'Código inválido', kind: 'error' });
      return;
    }
    setSaving(true);
    try {
      const data = {
        codigo, nombre: form.nombre.trim(), naturaleza: form.naturaleza,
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

  async function handleRestaurar(c: CuentaContableItem) {
    try { await api.restaurarCuenta(c.id); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo restaurar', kind: 'error' }); }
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
      {loading ? (
        <div className="py-8 text-center text-[16px] text-[#484f58]">Cargando…</div>
      ) : (
        <table className="w-full text-[15px]">
          <thead>
            <tr className="border-b border-[#30363d] text-left">
              <th className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Código</th>
              <th className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Nombre</th>
              <th className="sticky top-0 z-10 bg-[#0d1117] pl-3 pr-6 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Naturaleza</th>
              <th className="sticky top-0 z-10 bg-[#0d1117] pl-3 pr-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Rol fiscal</th>
              <th className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Estado</th>
              <th className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 w-24"></th>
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
                <td className="px-3 py-2 text-[#e6edf3]">{c.nombre}</td>
                <td className="pl-3 pr-6 py-2 text-[#8b949e]">{c.naturaleza === 'deudora' ? 'Deudora' : 'Acreedora'}</td>
                <td className="pl-3 pr-3 py-2">{c.rol_fiscal ? <Badge variant="default">{ROL_FISCAL_LABEL[c.rol_fiscal]}</Badge> : <span className="text-[#484f58]">—</span>}</td>
                <td className="px-3 py-2"><Badge variant={c.activa ? 'ok' : 'muted'}>{c.activa ? 'Activa' : 'Archivada'}</Badge></td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-1">
                    <button onClick={() => openEdit(c)} title="Editar" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]">
                      <PencilLine size={14} />
                    </button>
                    {c.activa ? (
                      <button onClick={() => handleArchivar(c)} title="Archivar" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                        <Archive size={14} />
                      </button>
                    ) : (
                      <button onClick={() => handleRestaurar(c)} title="Restaurar" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#3fb950]/10 hover:text-[#3fb950]">
                        <ArchiveRestore size={14} />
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
              <Input label="Código" value={form.codigo} maxLength={8}
                onChange={e => setForm(f => ({ ...f, codigo: e.target.value.replace(/\D/g, '').slice(0, 8) }))} placeholder="430" />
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
    </div>
  );
});

// ── Libro mayor ──────────────────────────────────────────────

function LibroMayorTab({ titularId }: { titularId: number }) {
  const [cuentas, setCuentas] = useState<CuentaContableItem[]>([]);
  const [cuentaId, setCuentaId] = useState<number | ''>('');

  useEffect(() => {
    setCuentaId('');
    api.listarPlanCuentas(titularId, true).then(setCuentas).catch(() => {});
  }, [titularId]);

  const cuenta = cuentas.find(c => c.id === cuentaId) ?? null;
  const cuentasOrdenadas = [...cuentas].sort((a, b) => a.codigo.localeCompare(b.codigo));

  return (
    <div className="flex flex-col gap-4 py-6" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
      <div className="max-w-sm">
        <Select label="Cuenta" value={cuentaId} onChange={e => setCuentaId(e.target.value ? Number(e.target.value) : '')}>
          <SelectOption value="">Selecciona una cuenta…</SelectOption>
          {cuentasOrdenadas.map(c => (
            <SelectOption key={c.id} value={String(c.id)}>{c.codigo} — {c.nombre}{!c.activa ? ' (archivada)' : ''}</SelectOption>
          ))}
        </Select>
      </div>
      {cuenta ? <LibroMayorContenido cuenta={cuenta} /> : (
        <p className="text-[15px] text-[#484f58]">Elige una cuenta para ver sus movimientos y saldo acumulado.</p>
      )}
    </div>
  );
}

function LibroMayorContenido({ cuenta }: { cuenta: CuentaContableItem }) {
  const [items, setItems]   = useState<ApunteExtractoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [generando, setGenerando] = useState(false);

  async function handlePdf() {
    setGenerando(true);
    try {
      await api.exportarLibroMayorPdf(cuenta.id, desde || undefined, hasta || undefined);
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo generar el PDF', kind: 'error' });
    } finally { setGenerando(false); }
  }

  useEffect(() => {
    let activo = true;
    setLoading(true);
    api.extractoCuenta(cuenta.id, desde || undefined, hasta || undefined)
      .then(r => { if (activo) setItems(r); })
      .catch(console.error)
      .finally(() => { if (activo) setLoading(false); });
    return () => { activo = false; };
  }, [cuenta.id, desde, hasta]);

  let saldoAcumulado = 0;
  const filas = items.map(it => {
    saldoAcumulado += it.debe - it.haber;
    return { ...it, saldo: saldoAcumulado };
  });
  const totalDebe  = items.reduce((s, i) => s + i.debe, 0);
  const totalHaber = items.reduce((s, i) => s + i.haber, 0);
  // D = saldo neto deudor (debe > haber), A = acreedor (haber > debe)
  const doa = (s: number) => s > 0 ? 'D' : s < 0 ? 'A' : '';

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 max-w-xl">
        <Input label="Desde" type="date" value={desde} onChange={e => setDesde(e.target.value)} />
        <Input label="Hasta" type="date" value={hasta} onChange={e => setHasta(e.target.value)} />
      </div>
      {loading ? (
        <div className="py-8 text-center text-[16px] text-[#484f58]">Cargando…</div>
      ) : items.length === 0 ? (
        <div className="py-8 text-center text-[16px] text-[#484f58]">Sin movimientos en esta cuenta.</div>
      ) : (
        <table className="w-full max-w-4xl text-[14px]">
          <thead>
            <tr className="border-b border-[#30363d] text-left text-[#484f58]">
              <th className="py-1.5" style={{ paddingRight: '28px' }}>Fecha</th>
              <th className="py-1.5" style={{ paddingRight: '28px' }}>Nº</th>
              <th className="py-1.5" style={{ paddingRight: '28px' }}>Concepto</th>
              <th className="py-1.5 text-right" style={{ paddingRight: '28px' }}>Debe</th>
              <th className="py-1.5 text-right" style={{ paddingRight: '28px' }}>Haber</th>
              <th className="py-1.5 text-right">Saldo D/A</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f, idx) => (
              <tr key={idx} className="border-b border-[#21262d]">
                <td className="py-1.5" style={{ paddingRight: '28px' }}>{fDate(f.fecha)}</td>
                <td className="py-1.5 font-mono text-[#8b949e]" style={{ paddingRight: '28px' }}>
                  {f.numero ?? '—'}{f.estado === 'anulado' && <span className="text-[#f85149]"> (anulado)</span>}
                </td>
                <td className="py-1.5 text-[#8b949e]" style={{ paddingRight: '28px' }}>{f.concepto}</td>
                <td className="py-1.5 text-right tabular-nums" style={{ paddingRight: '28px' }}>{f.debe > 0 ? eur(f.debe) : ''}</td>
                <td className="py-1.5 text-right tabular-nums" style={{ paddingRight: '28px' }}>{f.haber > 0 ? eur(f.haber) : ''}</td>
                <td className="py-1.5 text-right tabular-nums font-medium text-[#e6edf3]">
                  {eur(Math.abs(f.saldo))}{' '}
                  <span className="text-[12px] font-bold text-[#58a6ff]">{doa(f.saldo)}</span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-[#30363d] font-medium text-[#e6edf3]">
              <td colSpan={3} className="py-2 text-right" style={{ paddingRight: '28px' }}>Totales</td>
              <td className="py-2 text-right tabular-nums" style={{ paddingRight: '28px' }}>{eur(totalDebe)}</td>
              <td className="py-2 text-right tabular-nums" style={{ paddingRight: '28px' }}>{eur(totalHaber)}</td>
              <td className="py-2 text-right tabular-nums">
                {eur(Math.abs(saldoAcumulado))}{' '}
                <span className="text-[12px] font-bold text-[#58a6ff]">{doa(saldoAcumulado)}</span>
              </td>
            </tr>
          </tfoot>
        </table>
      )}
      <div>
        <Button size="sm" variant="primary" onClick={handlePdf} disabled={generando || loading || items.length === 0}>
          <Download size={14} /> {generando ? 'Generando…' : 'Generar PDF'}
        </Button>
      </div>
    </div>
  );
}

// ── Asiento manual ────────────────────────────────────────────

interface LineaForm {
  id?:            number | null;
  cuenta_id:      number | '';
  debe_euros:     string;
  haber_euros:    string;
  concepto_linea: string;
}

function lineaVacia(): LineaForm {
  return { id: null, cuenta_id: '', debe_euros: '', haber_euros: '', concepto_linea: '' };
}

function NuevoAsientoTab({ titularId, onCreado, numeroInicial }: { titularId: number; onCreado: () => void; numeroInicial?: number | null }) {
  const [cuentas, setCuentas]             = useState<CuentaContableItem[]>([]);
  const [busqueda, setBusqueda]           = useState(numeroInicial ? String(numeroInicial) : '');
  const [buscando, setBuscando]           = useState(false);
  const [asientoEditando, setAsientoEditando] = useState<AsientoDetalle | null>(null);
  const [vecinos, setVecinos]             = useState<VecinosAsiento | null>(null);
  const [fecha, setFecha]                 = useState(new Date().toISOString().slice(0, 10));
  const [concepto, setConcepto]           = useState('');
  const [lineas, setLineas]               = useState<LineaForm[]>([lineaVacia(), lineaVacia()]);
  const [saving, setSaving]               = useState(false);
  const [focusedIdx, setFocusedIdx]       = useState<number | null>(null);

  useEffect(() => {
    api.listarPlanCuentas(titularId).then(cs => setCuentas(cs.filter(c => c.codigo.length === 8))).catch(() => {});
  }, [titularId]);

  useEffect(() => {
    if (!numeroInicial) return;
    cargarPorNumero(numeroInicial);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function cargarDesdeDetalle(d: AsientoDetalle) {
    setAsientoEditando(d);
    setFecha(d.fecha.slice(0, 10));
    setConcepto(d.concepto);
    setLineas(d.apuntes.map(ap => ({
      id: ap.id,
      cuenta_id: ap.cuenta_id,
      debe_euros:  ap.debe  > 0 ? (ap.debe  / 100).toFixed(2) : '',
      haber_euros: ap.haber > 0 ? (ap.haber / 100).toFixed(2) : '',
      concepto_linea: ap.concepto_linea ?? '',
    })));
  }

  async function cargarPorNumero(numero: number) {
    setBuscando(true);
    try {
      const result = await api.buscarAsientoPorNumero(titularId, numero);
      if (result) {
        cargarDesdeDetalle(result);
        setBusqueda(String(numero));
        if (result.numero != null) {
          const v = await api.vecinosAsiento(titularId, result.numero);
          setVecinos(v);
        }
      } else {
        await message(`No se encontró el asiento nº ${numero}.`, { title: 'No encontrado', kind: 'info' });
      }
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'Error al buscar', kind: 'error' });
    } finally { setBuscando(false); }
  }

  async function handleBuscar() {
    const numero = parseInt(busqueda);
    if (isNaN(numero) || numero <= 0) return;
    await cargarPorNumero(numero);
  }

  function limpiarFormulario() {
    setBusqueda('');
    setAsientoEditando(null);
    setVecinos(null);
    setFecha(new Date().toISOString().slice(0, 10));
    setConcepto('');
    setLineas([lineaVacia(), lineaVacia()]);
  }

  function actualizarLinea(idx: number, patch: Partial<LineaForm>) {
    setLineas(ls => ls.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }
  function addLinea() { setLineas(ls => [...ls, lineaVacia()]); }
  function quitarLinea(idx: number) { setLineas(ls => ls.filter((_, i) => i !== idx)); }

  const debeCentimos  = (l: LineaForm) => Math.round((parseFloat(l.debe_euros  || '0') || 0) * 100);
  const haberCentimos = (l: LineaForm) => Math.round((parseFloat(l.haber_euros || '0') || 0) * 100);
  const totalDebe    = lineas.reduce((s, l) => s + debeCentimos(l),  0);
  const totalHaber   = lineas.reduce((s, l) => s + haberCentimos(l), 0);
  const lineasValidas = lineas.filter(l => l.cuenta_id !== '' && (debeCentimos(l) > 0 || haberCentimos(l) > 0));
  const cuadra = totalDebe === totalHaber && totalDebe > 0 && lineasValidas.length >= 2;
  const esAnulado = asientoEditando?.estado === 'anulado';
  const esAutomatico = asientoEditando != null && asientoEditando.origen !== 'manual';

  function handleCuadrar() {
    if (focusedIdx === null) return;
    const otrosDebe  = lineas.reduce((s, l, i) => i !== focusedIdx ? s + debeCentimos(l)  : s, 0);
    const otrosHaber = lineas.reduce((s, l, i) => i !== focusedIdx ? s + haberCentimos(l) : s, 0);
    if (otrosDebe > otrosHaber) {
      // faltan habers: poner en haber, limpiar debe de esta línea
      actualizarLinea(focusedIdx, { haber_euros: ((otrosDebe - otrosHaber) / 100).toFixed(2), debe_euros: '' });
    } else if (otrosHaber > otrosDebe) {
      // faltan debes: poner en debe, limpiar haber de esta línea
      actualizarLinea(focusedIdx, { debe_euros: ((otrosHaber - otrosDebe) / 100).toFixed(2), haber_euros: '' });
    }
  }

  async function handleGuardar() {
    if (!concepto.trim() || !cuadra) return;
    setSaving(true);
    try {
      if (asientoEditando) {
        if (!esAnulado) {
          await api.actualizarCabecera(asientoEditando.id, fecha, concepto.trim());
        } else {
          await api.actualizarConcepto(asientoEditando.id, concepto.trim());
        }
        if (!esAnulado) {
          for (const l of lineasValidas) {
            const data = {
              cuenta_id: Number(l.cuenta_id),
              debe:  debeCentimos(l),
              haber: haberCentimos(l),
              concepto_linea: l.concepto_linea.trim() || null,
            };
            if (!l.id) await api.agregarApunte(asientoEditando.id, data);
            else await api.actualizarApunte(l.id, data);
          }
          const idsFinales = new Set(lineasValidas.filter(l => l.id).map(l => l.id as number));
          for (const ap of asientoEditando.apuntes) {
            if (!idsFinales.has(ap.id)) await api.eliminarApunte(ap.id);
          }
        }
        await message('Asiento actualizado correctamente.', { title: 'Guardado', kind: 'info' });
        const actualizado = await api.obtenerAsiento(asientoEditando.id);
        cargarDesdeDetalle(actualizado);
      } else {
        const asiento = await api.crearAsiento({ titular_id: titularId, fecha, concepto: concepto.trim() });
        for (const l of lineasValidas) {
          await api.agregarApunte(asiento.id, {
            cuenta_id: Number(l.cuenta_id),
            debe:  debeCentimos(l),
            haber: haberCentimos(l),
            concepto_linea: l.concepto_linea.trim() || null,
          });
        }
        await api.confirmar(asiento.id);
        limpiarFormulario();
        onCreado();
      }
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar el asiento', kind: 'error' });
    } finally { setSaving(false); }
  }

  return (
    <div className="flex flex-col gap-4 py-6" style={{ paddingLeft: '32px', paddingRight: '27px' }}>

      {/* Búsqueda por número */}
      <div className="flex items-end gap-2">
        {/* Flecha ← anterior */}
        <button
          onClick={() => { if (vecinos?.anterior != null) cargarPorNumero(vecinos.anterior); }}
          disabled={!asientoEditando || !vecinos?.anterior || buscando}
          title={vecinos?.anterior != null ? `Ir al asiento nº ${vecinos.anterior}` : 'No hay asiento anterior'}
          className="flex h-9 w-9 items-center justify-center rounded border border-[#30363d] text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronLeft size={16} />
        </button>
        <Input
          label="Nº de asiento"
          value={busqueda}
          onChange={e => setBusqueda(e.target.value.replace(/\D/g, ''))}
          onKeyDown={e => { if (e.key === 'Enter' && busqueda) handleBuscar(); }}
          placeholder="Vacío = nuevo asiento"
          className="w-36"
        />
        {/* Flecha → siguiente */}
        <button
          onClick={() => { if (vecinos?.siguiente != null) cargarPorNumero(vecinos.siguiente); }}
          disabled={!asientoEditando || !vecinos?.siguiente || buscando}
          title={vecinos?.siguiente != null ? `Ir al asiento nº ${vecinos.siguiente}` : 'No hay asiento siguiente'}
          className="flex h-9 w-9 items-center justify-center rounded border border-[#30363d] text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronRight size={16} />
        </button>
        <Button size="sm" variant="secondary" onClick={handleBuscar} disabled={!busqueda || buscando}>
          {buscando ? 'Buscando…' : 'Cargar'}
        </Button>
        {asientoEditando && (
          <Button size="sm" variant="secondary" onClick={limpiarFormulario}>
            + Nuevo asiento
          </Button>
        )}
      </div>

      {/* Banner asiento automático */}
      {esAutomatico && (
        <div className="flex items-center gap-2 rounded-md px-4 py-2.5 text-[14px]"
          style={{ background: 'rgba(210,153,34,0.10)', border: '1px solid rgba(210,153,34,0.35)', color: '#d29922' }}>
          Asiento generado automáticamente ({ORIGEN_LABEL[asientoEditando!.origen] ?? asientoEditando!.origen}). Puedes editarlo, pero los cambios no se reflejan en el documento origen.
        </div>
      )}

      {/* Banner asiento anulado */}
      {esAnulado && (
        <div className="flex items-center gap-2 rounded-md px-4 py-2.5 text-[14px]"
          style={{ background: 'rgba(248,81,73,0.08)', border: '1px solid rgba(248,81,73,0.30)', color: '#f85149' }}>
          Asiento anulado — solo se puede modificar el concepto. Las cuentas e importes no se pueden editar.
        </div>
      )}

      {/* Cabecera */}
      <div className="grid gap-3 max-w-2xl" style={{ gridTemplateColumns: '160px 1fr' }}>
        <Input label="Fecha" type="date" value={fecha} onChange={e => setFecha(e.target.value)} disabled={esAnulado} />
        <Input label="Concepto" value={concepto} onChange={e => setConcepto(e.target.value)} placeholder="Descripción del asiento" />
      </div>

      {/* Líneas / apuntes */}
      {!esAnulado && (
        <div className="flex flex-col gap-2">
          {/* Cabecera de columnas */}
          <div className="grid gap-2 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]"
            style={{ gridTemplateColumns: '3fr 110px 110px 2fr 36px' }}>
            <span className="px-1">Cuenta</span>
            <span className="px-1 text-right">Debe</span>
            <span className="px-1 text-right">Haber</span>
            <span className="px-1">Concepto de línea</span>
            <span />
          </div>
          {lineas.map((l, idx) => (
            <div key={idx} className="grid items-center gap-2" style={{ gridTemplateColumns: '3fr 110px 110px 2fr 36px' }}>
              <Select value={l.cuenta_id === '' ? '' : String(l.cuenta_id)}
                onChange={e => actualizarLinea(idx, { cuenta_id: e.target.value === '' ? '' : Number(e.target.value) })}>
                <SelectOption value="">— Selecciona cuenta —</SelectOption>
                {cuentas.map(c => <SelectOption key={c.id} value={String(c.id)}>{c.codigo} — {c.nombre}</SelectOption>)}
              </Select>
              <input
                type="number" min="0" step="0.01" placeholder="0.00"
                value={l.debe_euros}
                onChange={e => actualizarLinea(idx, { debe_euros: e.target.value })}
                onFocus={() => setFocusedIdx(idx)} onBlur={() => setFocusedIdx(null)}
                className="h-9 w-full rounded border border-[#30363d] bg-[#0d1117] px-2 text-right text-[14px] text-[#e6edf3] tabular-nums focus:border-[#58a6ff] focus:outline-none"
              />
              <input
                type="number" min="0" step="0.01" placeholder="0.00"
                value={l.haber_euros}
                onChange={e => actualizarLinea(idx, { haber_euros: e.target.value })}
                onFocus={() => setFocusedIdx(idx)} onBlur={() => setFocusedIdx(null)}
                className="h-9 w-full rounded border border-[#30363d] bg-[#0d1117] px-2 text-right text-[14px] text-[#e6edf3] tabular-nums focus:border-[#58a6ff] focus:outline-none"
              />
              <Input value={l.concepto_linea} onChange={e => actualizarLinea(idx, { concepto_linea: e.target.value })} placeholder="Opcional" />
              <button onClick={() => quitarLinea(idx)} disabled={lineas.length <= 2} title="Quitar línea"
                className="flex h-9 w-9 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149] disabled:opacity-30">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {!esAnulado && (
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={addLinea} className="self-start">
            <Plus size={15} /> Añadir línea
          </Button>
          <Button size="sm" variant="secondary" disabled={focusedIdx === null} onMouseDown={e => e.preventDefault()} onClick={handleCuadrar}
            title="Rellena el Debe o Haber de la línea activa con el importe que falta para cuadrar">
            Cuadrar
          </Button>
        </div>
      )}

      {!esAnulado && (
        <div className="flex items-center justify-between rounded-md border border-[#30363d] px-4 py-3">
          <span className="text-[15px] text-[#8b949e]">Debe: <span className="text-[#e6edf3] font-medium">{eur(totalDebe)}</span></span>
          <span className="text-[15px] text-[#8b949e]">Haber: <span className="text-[#e6edf3] font-medium">{eur(totalHaber)}</span></span>
          <Badge variant={cuadra ? 'ok' : 'warn'}>{cuadra ? 'Cuadra' : 'No cuadra'}</Badge>
        </div>
      )}

      <Button
        size="sm" variant="primary" className="self-end"
        onClick={handleGuardar}
        disabled={saving || !concepto.trim() || (!esAnulado && !cuadra)}
      >
        {saving ? 'Guardando…' : asientoEditando ? 'Guardar cambios' : 'Crear y confirmar asiento'}
      </Button>
    </div>
  );
}
