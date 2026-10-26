import { useEffect, useState, useCallback, useRef, forwardRef, useImperativeHandle, Fragment } from 'react';
import { Plus, Trash2, Download, ChevronDown, ChevronUp, ChevronLeft, Ban, PencilLine, Archive, ArchiveRestore, Minus, Check, X, BookOpen, BookText, ListTree, FilePlus2 } from 'lucide-react';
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
  const planCuentasRef = useRef<{ openNew: () => void }>(null);
  const [generandoPlanPdf, setGenerandoPlanPdf] = useState(false);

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
        {seccion === 'diario' && <LibroDiarioTab titularId={activoId} />}
        {seccion === 'plan' && <PlanCuentasTab ref={planCuentasRef} titularId={activoId} />}
        {seccion === 'mayor' && <LibroMayorTab titularId={activoId} />}
        {seccion === 'nuevo' && <NuevoAsientoTab titularId={activoId} onCreado={() => setSeccion('diario')} />}
      </div>
    </>
  );
}

// ── Libro diario ──────────────────────────────────────────────

interface ApunteEdit {
  id:             number | null; // null = línea nueva, aún no guardada
  cuenta_id:      number | '';
  lado:           'debe' | 'haber';
  importe_euros:  string;
  concepto_linea: string;
}

function LibroDiarioTab({ titularId }: { titularId: number }) {
  const [itemsRaw, setItems]      = useState<AsientoListItem[]>([]);
  const [loading, setLoading]     = useState(true);
  const [desde, setDesde]         = useState('');
  const [hasta, setHasta]         = useState('');
  const [origen, setOrigen]       = useState('');
  const [estado, setEstado]       = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [detalle, setDetalle]     = useState<AsientoDetalle | null>(null);
  const [exportando, setExportando] = useState(false);
  const [generandoPdf, setGenerandoPdf] = useState(false);
  const [generandoAsientoPdf, setGenerandoAsientoPdf] = useState(false);
  const [editandoConcepto, setEditandoConcepto] = useState(false);
  const [conceptoTexto, setConceptoTexto] = useState('');
  const [fechaTexto, setFechaTexto] = useState('');
  const [editandoApunteId, setEditandoApunteId] = useState<number | null>(null);
  const [conceptoLineaTexto, setConceptoLineaTexto] = useState('');
  const [editandoCuentaApunteId, setEditandoCuentaApunteId] = useState<number | null>(null);
  const [cuentaApunteValue, setCuentaApunteValue] = useState<number | ''>('');
  const [cuentasPlan, setCuentasPlan] = useState<CuentaContableItem[]>([]);
  const [editandoApuntes, setEditandoApuntes] = useState(false);
  const [apuntesEdit, setApuntesEdit] = useState<ApunteEdit[]>([]);
  const [guardandoApuntes, setGuardandoApuntes] = useState(false);
  const [focusedIdxEdit, setFocusedIdxEdit] = useState<number | null>(null);
  const { sorted: items, sortField, sortDir, onSort } = useSort(itemsRaw);

  useEffect(() => {
    // Solo cuentas "posteables" (8 dígitos) — las de grupo (430, 473…) no
    // aceptan apuntes directamente, ver exigir_cuenta_postable en el backend.
    api.listarPlanCuentas(titularId).then(cs => setCuentasPlan(cs.filter(c => c.codigo.length === 8))).catch(() => {});
  }, [titularId]);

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
    setEditandoConcepto(false); setEditandoApunteId(null); setEditandoCuentaApunteId(null); setEditandoApuntes(false);
    if (expandedId === a.id) { setExpandedId(null); setDetalle(null); return; }
    setExpandedId(a.id);
    try { setDetalle(await api.obtenerAsiento(a.id)); }
    catch (e) { console.error(e); }
  }

  function iniciarEdicionApuntes(d: AsientoDetalle) {
    setApuntesEdit(d.apuntes.map(ap => ({
      id: ap.id,
      cuenta_id: ap.cuenta_id,
      lado: ap.debe > 0 ? 'debe' : 'haber',
      importe_euros: ((ap.debe > 0 ? ap.debe : ap.haber) / 100).toFixed(2),
      concepto_linea: ap.concepto_linea ?? '',
    })));
    setEditandoApuntes(true);
  }

  function actualizarLineaEdit(idx: number, patch: Partial<ApunteEdit>) {
    setApuntesEdit(ls => ls.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }
  function addLineaEdit() {
    setApuntesEdit(ls => [...ls, { id: null, cuenta_id: '', lado: 'debe', importe_euros: '', concepto_linea: '' }]);
  }
  function quitarLineaEdit(idx: number) {
    setApuntesEdit(ls => ls.filter((_, i) => i !== idx));
  }

  function handleCuadrarEdit() {
    if (focusedIdxEdit === null) return;
    const objetivo = apuntesEdit[focusedIdxEdit];
    if (!objetivo) return;
    const importeCent = (l: ApunteEdit) => Math.round((parseFloat(l.importe_euros || '0') || 0) * 100);
    const totalDebeOtras  = apuntesEdit.reduce((s, l, i) => s + (i !== focusedIdxEdit && l.lado === 'debe'  ? importeCent(l) : 0), 0);
    const totalHaberOtras = apuntesEdit.reduce((s, l, i) => s + (i !== focusedIdxEdit && l.lado === 'haber' ? importeCent(l) : 0), 0);
    const necesario = objetivo.lado === 'debe' ? totalHaberOtras - totalDebeOtras : totalDebeOtras - totalHaberOtras;
    actualizarLineaEdit(focusedIdxEdit, { importe_euros: (Math.max(necesario, 0) / 100).toFixed(2) });
  }

  async function handleGuardarApuntes(asientoId: number, original: AsientoDetalle) {
    const importeCent = (l: ApunteEdit) => Math.round((parseFloat(l.importe_euros || '0') || 0) * 100);
    const validas = apuntesEdit.filter(l => l.cuenta_id !== '' && importeCent(l) > 0);
    setGuardandoApuntes(true);
    try {
      // Primero se añaden las líneas nuevas y se actualizan las existentes
      // (el recuento de líneas nunca baja), y solo al final se borran las
      // que ya no están — así nunca se pasa por debajo del mínimo de 2.
      for (const l of validas) {
        const data = {
          cuenta_id: Number(l.cuenta_id),
          debe: l.lado === 'debe' ? importeCent(l) : 0,
          haber: l.lado === 'haber' ? importeCent(l) : 0,
          concepto_linea: l.concepto_linea.trim() || null,
        };
        if (l.id === null) await api.agregarApunte(asientoId, data);
        else await api.actualizarApunte(l.id, data);
      }
      const idsFinales = new Set(validas.filter(l => l.id !== null).map(l => l.id as number));
      for (const ap of original.apuntes) {
        if (!idsFinales.has(ap.id)) await api.eliminarApunte(ap.id);
      }
      setEditandoApuntes(false);
      setDetalle(await api.obtenerAsiento(asientoId));
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar', kind: 'error' });
    } finally { setGuardandoApuntes(false); }
  }

  async function handleGuardarConcepto(asientoId: number, estadoActual: string) {
    try {
      if (estadoActual === 'anulado') {
        await api.actualizarConcepto(asientoId, conceptoTexto.trim());
      } else {
        await api.actualizarCabecera(asientoId, fechaTexto, conceptoTexto.trim());
      }
      setEditandoConcepto(false);
      setDetalle(await api.obtenerAsiento(asientoId));
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar', kind: 'error' });
    }
  }

  async function handleGuardarConceptoLinea(asientoId: number, apunteId: number) {
    try {
      await api.actualizarConceptoApunte(apunteId, conceptoLineaTexto.trim() || null);
      setEditandoApunteId(null);
      setDetalle(await api.obtenerAsiento(asientoId));
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar', kind: 'error' });
    }
  }

  async function handleGuardarCuentaApunte(asientoId: number, ap: { id: number; debe: number; haber: number; concepto_linea: string | null }) {
    if (cuentaApunteValue === '') return;
    try {
      await api.actualizarApunte(ap.id, { cuenta_id: cuentaApunteValue, debe: ap.debe, haber: ap.haber, concepto_linea: ap.concepto_linea ?? null });
      setEditandoCuentaApunteId(null);
      setDetalle(await api.obtenerAsiento(asientoId));
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar', kind: 'error' });
    }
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

  async function handleGenerarPdfAsiento(id: number) {
    setGenerandoAsientoPdf(true);
    try {
      await api.exportarAsientoPdf(id);
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo generar el PDF', kind: 'error' });
    } finally { setGenerandoAsientoPdf(false); }
  }

  async function handleExportarPdf() {
    setGenerandoPdf(true);
    try {
      await api.exportarLibroDiarioPdf(titularId, items, desde || undefined, hasta || undefined);
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo generar el PDF', kind: 'error' });
    } finally { setGenerandoPdf(false); }
  }

  const importeCentimosEdit = (l: ApunteEdit) => Math.round((parseFloat(l.importe_euros || '0') || 0) * 100);
  const totalDebeEdit  = apuntesEdit.reduce((s, l) => s + (l.lado === 'debe' ? importeCentimosEdit(l) : 0), 0);
  const totalHaberEdit = apuntesEdit.reduce((s, l) => s + (l.lado === 'haber' ? importeCentimosEdit(l) : 0), 0);
  const lineasValidasEdit = apuntesEdit.filter(l => l.cuenta_id !== '' && importeCentimosEdit(l) > 0);
  const cuadraEdit = totalDebeEdit === totalHaberEdit && totalDebeEdit > 0 && lineasValidasEdit.length >= 2;

  return (
    <div className="flex flex-col h-full min-h-0">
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

      <div className="flex-1 overflow-y-auto min-h-0" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
      {loading ? (
        <div className="py-8 text-center text-[16px] text-[#484f58]">Cargando…</div>
      ) : items.length === 0 ? (
        <div className="py-8 text-center text-[16px] text-[#484f58]">No hay asientos con estos filtros.</div>
      ) : (
        <table className="w-full text-[15px]">
          <thead>
            <tr className="border-b border-[#30363d] text-left">
              <SortTh label="Fecha" sortKey="fecha" current={sortField} dir={sortDir} onSort={onSort}
                className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]" />
              <SortTh label="Nº" sortKey="numero" current={sortField} dir={sortDir} onSort={onSort}
                className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]" />
              <SortTh label="Concepto" sortKey="concepto" current={sortField} dir={sortDir} onSort={onSort}
                className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]" />
              <SortTh label="Origen" sortKey="origen" current={sortField} dir={sortDir} onSort={onSort}
                className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]" />
              <SortTh label="Debe" sortKey="total_debe" current={sortField} dir={sortDir} onSort={onSort}
                className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] text-right" />
              <SortTh label="Haber" sortKey="total_haber" current={sortField} dir={sortDir} onSort={onSort}
                className="sticky top-0 z-10 bg-[#0d1117] py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] text-right" style={{ paddingLeft: '12px', paddingRight: '24px' }} />
              <SortTh label="Estado" sortKey="estado" current={sortField} dir={sortDir} onSort={onSort}
                className="sticky top-0 z-10 bg-[#0d1117] py-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]" style={{ paddingLeft: '12px', paddingRight: '12px' }} />
              <th className="sticky top-0 z-10 bg-[#0d1117] px-3 py-2 w-24"></th>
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
                  <td className="py-2 text-right tabular-nums" style={{ paddingLeft: '12px', paddingRight: '24px' }}>{eur(a.total_haber)}</td>
                  <td className="py-2" style={{ paddingLeft: '12px', paddingRight: '12px' }}><Badge variant={ESTADO_VARIANT[a.estado] ?? 'muted'}>{ESTADO_LABEL[a.estado] ?? a.estado}</Badge></td>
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

                      <div className="flex items-center gap-2 mb-3">
                        {editandoConcepto ? (
                          <>
                            {detalle.estado !== 'anulado' && (
                              <Input type="date" value={fechaTexto} onChange={e => setFechaTexto(e.target.value)} className="w-40" />
                            )}
                            <Input value={conceptoTexto} onChange={e => setConceptoTexto(e.target.value)} className="flex-1" />
                            <Button size="sm" variant="primary" onClick={() => handleGuardarConcepto(detalle.id, detalle.estado)}>Guardar</Button>
                            <Button size="sm" variant="secondary" onClick={() => setEditandoConcepto(false)}>Cancelar</Button>
                          </>
                        ) : (
                          <>
                            <span className="text-[15px] text-[#8b949e]">{fDate(detalle.fecha)}</span>
                            <span className="flex-1 text-[15px] text-[#e6edf3]">{detalle.concepto}</span>
                            <button
                              onClick={() => { setEditandoConcepto(true); setConceptoTexto(detalle.concepto); setFechaTexto(detalle.fecha.slice(0, 10)); }}
                              title="Editar fecha y concepto del asiento"
                              className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]"
                            >
                              <PencilLine size={14} />
                            </button>
                            {!editandoApuntes && detalle.estado !== 'anulado' && (
                              <Button size="sm" variant="secondary" onClick={() => iniciarEdicionApuntes(detalle)}>
                                Editar importes / cuentas
                              </Button>
                            )}
                            <Button size="sm" variant="secondary" onClick={() => handleGenerarPdfAsiento(detalle.id)} disabled={generandoAsientoPdf}>
                              <Download size={14} /> {generandoAsientoPdf ? 'Generando…' : 'Generar PDF'}
                            </Button>
                          </>
                        )}
                      </div>

                      {editandoApuntes ? (
                        <div className="flex flex-col gap-2">
                          {apuntesEdit.map((l, idx) => (
                            <div key={idx} className="grid items-end gap-2" style={{ gridTemplateColumns: '2fr 100px 140px 1.5fr 40px' }}>
                              <Select label={idx === 0 ? 'Cuenta' : undefined} value={l.cuenta_id === '' ? '' : String(l.cuenta_id)}
                                onChange={e => actualizarLineaEdit(idx, { cuenta_id: e.target.value === '' ? '' : Number(e.target.value) })}>
                                <SelectOption value="">— Selecciona —</SelectOption>
                                {cuentasPlan.map(c => <SelectOption key={c.id} value={String(c.id)}>{c.codigo} — {c.nombre}</SelectOption>)}
                              </Select>
                              <Select label={idx === 0 ? 'Lado' : undefined} value={l.lado} onChange={e => actualizarLineaEdit(idx, { lado: e.target.value as 'debe' | 'haber' })}>
                                <SelectOption value="debe">Debe</SelectOption>
                                <SelectOption value="haber">Haber</SelectOption>
                              </Select>
                              <MoneyInput label={idx === 0 ? 'Importe (€)' : undefined} value={l.importe_euros} onChange={v => actualizarLineaEdit(idx, { importe_euros: v })}
                                onFocus={() => setFocusedIdxEdit(idx)} onBlur={() => setFocusedIdxEdit(null)} />
                              <Input label={idx === 0 ? 'Concepto de línea' : undefined} value={l.concepto_linea} onChange={e => actualizarLineaEdit(idx, { concepto_linea: e.target.value })} placeholder="Opcional" />
                              <button onClick={() => quitarLineaEdit(idx)} disabled={apuntesEdit.length <= 2} title="Quitar línea"
                                className="flex h-9 w-9 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149] disabled:opacity-30">
                                <Trash2 size={14} />
                              </button>
                            </div>
                          ))}

                          <div className="flex items-center gap-2">
                            <Button size="sm" variant="secondary" onClick={addLineaEdit} className="self-start">
                              <Plus size={15} /> Añadir línea
                            </Button>
                            <Button size="sm" variant="secondary" disabled={focusedIdxEdit === null} onMouseDown={e => e.preventDefault()} onClick={handleCuadrarEdit}
                              title="Rellena la casilla Debe/Haber activa con el importe que falta para cuadrar">
                              Cuadrar
                            </Button>
                          </div>

                          <div className="flex items-center justify-between rounded-md border border-[#30363d] px-4 py-3">
                            <span className="text-[15px] text-[#8b949e]">Debe: <span className="text-[#e6edf3] font-medium">{eur(totalDebeEdit)}</span></span>
                            <span className="text-[15px] text-[#8b949e]">Haber: <span className="text-[#e6edf3] font-medium">{eur(totalHaberEdit)}</span></span>
                            <Badge variant={cuadraEdit ? 'ok' : 'warn'}>{cuadraEdit ? 'Cuadra' : 'No cuadra'}</Badge>
                          </div>

                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="secondary" onClick={() => setEditandoApuntes(false)}>Cancelar</Button>
                            <Button size="sm" variant="primary" disabled={!cuadraEdit || guardandoApuntes} onClick={() => handleGuardarApuntes(detalle.id, detalle)}>
                              {guardandoApuntes ? 'Guardando…' : 'Guardar'}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <table className="w-full text-[14px]">
                          <thead>
                            <tr className="text-left text-[#484f58]">
                              <th className="py-1 pr-3">Cuenta</th>
                              <th className="py-1 pr-3">Concepto</th>
                              <th className="py-1 pr-3 text-right">Debe</th>
                              <th className="py-1 text-right">Haber</th>
                              <th className="py-1 w-8"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {detalle.apuntes.map(ap => (
                              <tr key={ap.id}>
                                <td className="py-1 pr-3 font-mono text-[#e6edf3]">
                                  {editandoCuentaApunteId === ap.id ? (
                                    <div className="flex items-center gap-1.5">
                                      <Select
                                        value={String(cuentaApunteValue)}
                                        onChange={e => setCuentaApunteValue(Number(e.target.value))}
                                        className="h-7 flex-1 text-[13px]"
                                      >
                                        {cuentasPlan.map(c => (
                                          <SelectOption key={c.id} value={String(c.id)}>{c.codigo} — {c.nombre}</SelectOption>
                                        ))}
                                      </Select>
                                      <button onClick={() => handleGuardarCuentaApunte(detalle.id, ap)} title="Guardar" className="text-[#3fb950] hover:text-[#56d364]">
                                        <Check size={14} />
                                      </button>
                                      <button onClick={() => setEditandoCuentaApunteId(null)} title="Cancelar" className="text-[#8b949e] hover:text-[#e6edf3]">
                                        <X size={14} />
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="group/cuenta inline-flex items-center gap-1">
                                      {ap.cuenta_codigo} — {ap.cuenta_nombre}
                                      {detalle.estado !== 'anulado' && (
                                        <button
                                          onClick={() => { setEditandoCuentaApunteId(ap.id); setCuentaApunteValue(ap.cuenta_id); }}
                                          title="Cambiar cuenta"
                                          className="flex h-5 w-5 items-center justify-center rounded text-[#484f58] opacity-0 group-hover/cuenta:opacity-100 hover:bg-[#21262d] hover:text-[#e6edf3] transition-opacity"
                                        >
                                          <PencilLine size={11} />
                                        </button>
                                      )}
                                    </span>
                                  )}
                                </td>
                                <td className="py-1 pr-3 text-[#8b949e]">
                                  {editandoApunteId === ap.id ? (
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        value={conceptoLineaTexto}
                                        onChange={e => setConceptoLineaTexto(e.target.value)}
                                        autoFocus
                                        className="h-7 flex-1 rounded border border-[#30363d] bg-[#0d1117] text-[14px] text-[#e6edf3] outline-none focus:border-[#58a6ff]"
                                        style={{ paddingLeft: '8px', paddingRight: '8px' }}
                                      />
                                      <button onClick={() => handleGuardarConceptoLinea(detalle.id, ap.id)} title="Guardar" className="text-[#3fb950] hover:text-[#56d364]">
                                        <Check size={14} />
                                      </button>
                                      <button onClick={() => setEditandoApunteId(null)} title="Cancelar" className="text-[#8b949e] hover:text-[#e6edf3]">
                                        <X size={14} />
                                      </button>
                                    </div>
                                  ) : (
                                    ap.concepto_linea ?? '—'
                                  )}
                                </td>
                                <td className="py-1 pr-3 text-right tabular-nums">{ap.debe > 0 ? eur(ap.debe) : ''}</td>
                                <td className="py-1 text-right tabular-nums">{ap.haber > 0 ? eur(ap.haber) : ''}</td>
                                <td className="py-1 text-right">
                                  {editandoApunteId !== ap.id && (
                                    <button
                                      onClick={() => { setEditandoApunteId(ap.id); setConceptoLineaTexto(ap.concepto_linea ?? ''); }}
                                      title="Editar concepto de la línea"
                                      className="flex h-6 w-6 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]"
                                    >
                                      <PencilLine size={12} />
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </td>
                  </tr>
                )}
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
              <th className="py-1.5 text-right">Saldo</th>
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
                <td className="py-1.5 text-right tabular-nums font-medium text-[#e6edf3]">{eur(f.saldo)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-[#30363d] font-medium text-[#e6edf3]">
              <td colSpan={3} className="py-2 text-right" style={{ paddingRight: '28px' }}>Totales</td>
              <td className="py-2 text-right tabular-nums" style={{ paddingRight: '28px' }}>{eur(totalDebe)}</td>
              <td className="py-2 text-right tabular-nums" style={{ paddingRight: '28px' }}>{eur(totalHaber)}</td>
              <td className="py-2 text-right tabular-nums">{eur(saldoAcumulado)}</td>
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
  const [focusedIdx, setFocusedIdx] = useState<number | null>(null);

  useEffect(() => {
    api.listarPlanCuentas(titularId).then(cs => setCuentas(cs.filter(c => c.codigo.length === 8))).catch(() => {});
  }, [titularId]);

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

  function handleCuadrar() {
    if (focusedIdx === null) return;
    const objetivo = lineas[focusedIdx];
    if (!objetivo) return;
    const totalDebeOtras  = lineas.reduce((s, l, i) => s + (i !== focusedIdx && l.lado === 'debe'  ? importeCentimos(l) : 0), 0);
    const totalHaberOtras = lineas.reduce((s, l, i) => s + (i !== focusedIdx && l.lado === 'haber' ? importeCentimos(l) : 0), 0);
    const necesario = objetivo.lado === 'debe' ? totalHaberOtras - totalDebeOtras : totalDebeOtras - totalHaberOtras;
    actualizarLinea(focusedIdx, { importe_euros: (Math.max(necesario, 0) / 100).toFixed(2) });
  }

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
            <MoneyInput label={idx === 0 ? 'Importe (€)' : undefined} value={l.importe_euros} onChange={v => actualizarLinea(idx, { importe_euros: v })}
              onFocus={() => setFocusedIdx(idx)} onBlur={() => setFocusedIdx(null)} />
            <Input label={idx === 0 ? 'Concepto de línea' : undefined} value={l.concepto_linea} onChange={e => actualizarLinea(idx, { concepto_linea: e.target.value })} placeholder="Opcional" />
            <button onClick={() => quitarLinea(idx)} disabled={lineas.length <= 2} title="Quitar línea"
              className="flex h-9 w-9 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149] disabled:opacity-30">
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" onClick={addLinea} className="self-start">
          <Plus size={15} /> Añadir línea
        </Button>
        <Button size="sm" variant="secondary" disabled={focusedIdx === null} onMouseDown={e => e.preventDefault()} onClick={handleCuadrar}
          title="Rellena la casilla Debe/Haber activa con el importe que falta para cuadrar">
          Cuadrar
        </Button>
      </div>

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
