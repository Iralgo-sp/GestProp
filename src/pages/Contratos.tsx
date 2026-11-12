import React, { useEffect, useState, useCallback } from 'react';
import {
  Plus, FileText, Calendar, ArrowRight,
  PlayCircle, RotateCcw, XCircle, Search, Trash2, PencilLine, Receipt, Shield, ChevronDown, ChevronUp, Percent, Check, X,
} from 'lucide-react';
import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Badge }       from '@/components/ui/badge';
import { Input, Textarea, MoneyInput } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { confirm, message } from '@/components/ui/confirm-dialog';
import {
  contratos as api, facturas as apiFac, fianzas as apiFianzas, revisiones as apiRevisiones,
  inmuebles as apiInm, arrendatarios as apiArr, cuentas as apiCuentas,
  type ContratoBasicoInput, type FianzaListItem, type FianzaMovimientoItem, type CuentaBancaria,
  type RevisionRentaItem,
} from '@/api';
import type { Inmueble, Arrendatario } from '@/types';
import { useTitular } from '@/context/TitularContext';
import { eur, eurMc, finDeMes, fDate, formatIban } from '@/lib/utils';
import { DocumentosBtn } from '@/components/ui/documentos-panel';

// ── Tipos locales (del backend económico simplificado) ────────

interface ContratoItem {
  id: number;
  codigo: string;
  tipo: string;
  estado: string;
  fecha_firma: string | null;
  fecha_inicio: string;
  fecha_fin_prevista: string | null;
  fecha_fin_real: string | null;
  inmueble_codigo: string | null;
  inmueble_nombre: string | null;
  inmueble_direccion: string | null;
  inmuebles_extra: string | null;
  arrendatario_id: number | null;
  arrendatario_nombre: string | null;
  arrendatario_recibe_factura: boolean | null;
  renta_importe: number | null;
}

// ── Estado badge ─────────────────────────────────────────────

const ESTADO_LABEL: Record<string, string> = {
  borrador:         'Borrador',
  pendiente_inicio: 'Pendiente',
  activo:           'Activo',
  finalizado:       'Finalizado',
  resuelto:         'Resuelto',
  cancelado:        'Cancelado',
};
const TIPO_LABEL: Record<string, string> = {
  vivienda_habitual: 'Vivienda',
  temporada:         'Temporada',
  uso_distinto:      'Uso distinto',
  garaje:            'Garaje',
  otro:              'Otro',
};

// ── Inmuebles adicionales (garaje, trastero…) ────────────────

function InmueblesAdicionalesField({
  inmueblesList, principalId, value, onChange, disabled,
}: {
  inmueblesList: Inmueble[];
  principalId:   string;
  value:         number[];
  onChange:      (next: number[]) => void;
  disabled?:     boolean;
}) {
  const [picker, setPicker] = useState('');
  const disponibles = inmueblesList.filter(i => String(i.id) !== principalId && !value.includes(i.id));

  function añadir() {
    if (!picker) return;
    onChange([...value, Number(picker)]);
    setPicker('');
  }

  function quitar(id: number) {
    onChange(value.filter(v => v !== id));
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="text-[14px] font-medium text-[#8b949e]">Inmuebles adicionales (opcional)</label>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map(id => {
            const inm = inmueblesList.find(i => i.id === id);
            return (
              <span key={id} className="flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#161b22] px-2.5 py-1 text-[14px] text-[#e6edf3]">
                {inm ? `${inm.codigo} — ${inm.nombre ?? inm.direccion}` : `#${id}`}
                {!disabled && (
                  <button type="button" onClick={() => quitar(id)} className="text-[#8b949e] hover:text-[#f85149]">
                    <X size={12} />
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}
      {!disabled && (
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <Select value={picker} onChange={e => setPicker(e.target.value)}>
              <option value="">— Añadir inmueble (garaje, trastero…) —</option>
              {disponibles.map(i => (
                <SelectOption key={i.id} value={String(i.id)}>{i.codigo} — {i.nombre ?? i.direccion}</SelectOption>
              ))}
            </Select>
          </div>
          <Button size="sm" variant="secondary" type="button" onClick={añadir} disabled={!picker}>
            <Plus size={14} /> Añadir
          </Button>
        </div>
      )}
    </div>
  );
}

// ── Reparto de renta entre inmuebles (cuando no son equivalentes) ─

/** ids del principal + adicionales, sin duplicados, en ese orden. */
function idsInmueblesContrato(principalId: string, adicionales: number[]): number[] {
  const pid = Number(principalId);
  const ids = Number.isNaN(pid) || pid === 0 ? [] : [pid];
  for (const id of adicionales) if (!ids.includes(id)) ids.push(id);
  return ids;
}

/** Construye el reparto a enviar al backend: vacío si hay un solo inmueble
 * o si no están todos los importes rellenos (en ese caso la facturación
 * reparte a partes iguales como respaldo), si no, uno por inmueble. */
function construirReparto(ids: number[], reparto: Record<number, string>): { inmueble_id: number; importe: number }[] {
  if (ids.length <= 1) return [];
  if (!ids.every(id => reparto[id] != null && reparto[id] !== '')) return [];
  return ids.map(id => ({ inmueble_id: id, importe: Math.round(parseFloat(reparto[id]) * 1000) }));
}

function RepartoRentaField({
  inmueblesList, ids, rentaTotalEuros, reparto, onChange,
}: {
  inmueblesList:   Inmueble[];
  ids:             number[];
  rentaTotalEuros: string;
  reparto:         Record<number, string>;
  onChange:        (next: Record<number, string>) => void;
}) {
  if (ids.length <= 1) return null;

  const total = parseFloat(rentaTotalEuros || '0') || 0;
  const suma = ids.reduce((s, id) => s + (parseFloat(reparto[id] || '0') || 0), 0);
  const diferencia = Math.round((total - suma) * 1000) / 1000;
  const cuadra = Math.abs(diferencia) < 0.0005;

  return (
    <div className="flex flex-col gap-2">
      <label className="text-[14px] font-medium text-[#8b949e]">
        Reparto de la renta entre los inmuebles (opcional — no siempre son equivalentes)
      </label>
      <div className="flex flex-col gap-2.5 rounded-md border border-[#30363d]" style={{ padding: '12px' }}>
        {ids.map(id => {
          const inm = inmueblesList.find(i => i.id === id);
          return (
            <div key={id} className="flex items-center gap-3">
              <span className="flex-1 text-[15px] text-[#e6edf3] truncate">
                {inm ? `${inm.codigo} — ${inm.nombre ?? inm.direccion}` : `#${id}`}
              </span>
              <div className="w-32">
                <MoneyInput value={reparto[id] ?? ''} onChange={v => onChange({ ...reparto, [id]: v })} placeholder="0,00" />
              </div>
            </div>
          );
        })}
        <p className={`text-[14px] ${cuadra ? 'text-[#3fb950]' : 'text-[#d29922]'}`}>
          {cuadra
            ? 'El reparto cuadra con la renta total.'
            : suma === 0
              ? 'Si lo dejas en blanco, la renta se repartirá a partes iguales al facturar.'
              : `Diferencia con la renta total: ${diferencia > 0 ? '+' : ''}${diferencia.toFixed(2)} €`}
        </p>
      </div>
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────

export function ContratosPage() {
  const { activoId } = useTitular();
  const [items, setItems]   = useState<ContratoItem[]>([]);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogTab, setDialogTab]   = useState<'contrato' | 'renta'>('contrato');
  const [saving, setSaving]         = useState(false);
  const [inmueblesList, setInmueblesList] = useState<Inmueble[]>([]);
  const [arrList, setArrList]            = useState<Arrendatario[]>([]);
  const [cuentasList, setCuentasList]    = useState<CuentaBancaria[]>([]);

  const [form, setForm] = useState({
    tipo:               'vivienda_habitual',
    fecha_inicio:       '',
    fecha_fin_prevista: '',
    inmueble_id:        '',
    inmuebles_adicionales: [] as number[],
    reparto:            {} as Record<number, string>,
    arrendatario_id:    '',
    renta_euros:        '',
    dia_vencimiento:    '5',
    plazo_pago_dias:    '7',
    forma_pago:         'transferencia',
    tipo_documento_fiscal: 'recibo',
    iva_pct:            '0',
    retencion_pct:      '0',
    cuenta_bancaria_id: '',
    notas:              '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await api.listar(activoId) as unknown as ContratoItem[]); }
    catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [activoId]);

  useEffect(() => { load(); }, [load]);

  function openNew() {
    Promise.all([
      apiInm.listar(activoId),
      apiArr.listar(),
      activoId ? apiCuentas.listar(activoId) : Promise.resolve([]),
    ]).then(([inm, arr, cuentas]) => {
      setInmueblesList((inm as Inmueble[]).filter(i => i.estado_ocupacion === 'disponible' || i.estado_ocupacion === 'reservado'));
      setArrList((arr as typeof arrList).filter(a => a.estado === 'activo'));
      setCuentasList(cuentas as CuentaBancaria[]);
    });
    setForm({
      tipo: 'vivienda_habitual', fecha_inicio: '', fecha_fin_prevista: '',
      inmueble_id: '', inmuebles_adicionales: [], reparto: {}, arrendatario_id: '', renta_euros: '',
      dia_vencimiento: '5', plazo_pago_dias: '7', forma_pago: 'transferencia',
      tipo_documento_fiscal: 'recibo', iva_pct: '0', retencion_pct: '0', cuenta_bancaria_id: '', notas: '',
    });
    setErrors({});
    setSaveError(null);
    setDialogTab('contrato');
    setDialogOpen(true);
  }

  async function handleSave() {
    const e: Record<string, string> = {};
    if (!form.inmueble_id)    e.inmueble_id    = 'Selecciona un inmueble';
    if (!form.arrendatario_id) e.arrendatario_id = 'Selecciona un arrendatario';
    if (!form.fecha_inicio)   e.fecha_inicio   = 'La fecha de inicio es obligatoria';
    if (!form.renta_euros || Number(form.renta_euros) <= 0) e.renta_euros = 'La renta debe ser mayor que 0';
    if (Object.keys(e).length > 0) {
      setErrors(e);
      if (e.renta_euros && !e.inmueble_id && !e.arrendatario_id && !e.fecha_inicio) setDialogTab('renta');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const input: ContratoBasicoInput = {
        tipo:               form.tipo,
        fecha_inicio:       form.fecha_inicio,
        fecha_fin_prevista: form.fecha_fin_prevista || null,
        inmueble_id:        Number(form.inmueble_id),
        inmuebles_adicionales: form.inmuebles_adicionales,
        reparto_inmuebles:  construirReparto(idsInmueblesContrato(form.inmueble_id, form.inmuebles_adicionales), form.reparto),
        arrendatario_id:    Number(form.arrendatario_id),
        renta_importe:      Math.round(parseFloat(form.renta_euros) * 1000),
        dia_vencimiento:    Number(form.dia_vencimiento),
        plazo_pago_dias:    Number(form.plazo_pago_dias),
        forma_pago:         form.forma_pago,
        tipo_documento_fiscal: form.tipo_documento_fiscal,
        iva_defecto:        Math.round(parseFloat(form.iva_pct) * 100),
        retencion_defecto:  Math.round(parseFloat(form.retencion_pct || '0') * 100),
        cuenta_bancaria_id: form.cuenta_bancaria_id ? Number(form.cuenta_bancaria_id) : null,
        notas:              form.notas || null,
      };
      await api.crear_basico(input);
      setDialogOpen(false);
      await load();
    } catch (err: any) {
      console.error(err);
      setSaveError(err?.mensaje ?? String(err));
    }
    finally { setSaving(false); }
  }

  async function handleActivar(id: number) {
    try { await api.activar(id); await load(); }
    catch (e) { console.error(e); }
  }

  async function handleReactivar(id: number) {
    const ok = await confirm('¿Reactivar este contrato? Volverá al estado Activo.', { title: 'Reactivar contrato', kind: 'warning' });
    if (!ok) return;
    try { await api.reactivar(id); await load(); }
    catch (e) { console.error(e); }
  }

  async function handleEliminar(item: ContratoItem) {
    const ok = await confirm(`¿Eliminar definitivamente el contrato "${item.codigo}"? Esta acción no se puede deshacer.`, { title: 'Eliminar contrato', kind: 'warning' });
    if (!ok) return;
    try { await api.eliminar(item.id); await load(); }
    catch (e: any) {
      const raw = e?.mensaje ?? String(e);
      const msg = /foreign key/i.test(raw)
        ? 'No se puede eliminar: el contrato tiene facturas, gastos o fianzas vinculadas. Finalízalo en su lugar.'
        : raw;
      await message(msg, { title: 'No se puede eliminar', kind: 'error' });
    }
  }

  const filtered = items.filter(i => {
    const q = search.toLowerCase();
    return !q ||
      i.codigo.toLowerCase().includes(q) ||
      (i.arrendatario_nombre ?? '').toLowerCase().includes(q) ||
      (i.inmueble_direccion ?? '').toLowerCase().includes(q);
  });

  const activos   = filtered.filter(i => i.estado === 'activo');
  const pendientes = filtered.filter(i => i.estado === 'pendiente_inicio' || i.estado === 'borrador');
  const cerrados  = filtered.filter(i => ['finalizado','resuelto','cancelado'].includes(i.estado));
  const activosTodos = items.filter(i => i.estado === 'activo');

  return (
    <>
      <PageHeader
        title="Contratos"
        subtitle={loading ? '' : `${activos.length} activo${activos.length !== 1 ? 's' : ''}`}
        actions={
          <>
            <FacturarEnBloqueBtn contratosActivos={activosTodos} onDone={load} />
            <Button size="sm" variant="primary" onClick={openNew}><Plus size={15} /> Nuevo contrato</Button>
          </>
        }
      />

      <div className="border-b border-[#30363d] py-2.5" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
        <div className="flex items-center h-9 w-72 rounded-md border border-[#30363d] bg-[#0d1117] focus-within:border-[#58a6ff]" style={{ paddingLeft: '10px', paddingRight: '10px' }}>
          <Search size={15} className="text-[#484f58] shrink-0" style={{ marginRight: '8px' }} />
          <input
            type="text"
            placeholder="Buscar contrato, arrendatario…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            autoComplete="off"
            className="flex-1 min-w-0 bg-transparent text-[15px] text-[#e6edf3] placeholder:text-[#484f58] outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-[#484f58] text-[16px]">Cargando…</div>
        ) : filtered.length === 0 ? (
          <EmptyState hasItems={items.length > 0} onNew={openNew} />
        ) : (
          <>
            <ContratoGrid items={activos}    title="Activos"     onActivar={handleActivar} onLoad={load} onEliminar={handleEliminar} grouped />
            <ContratoGrid items={pendientes} title="Pendientes"  onActivar={handleActivar} onLoad={load} onEliminar={handleEliminar} />
            <ContratoGrid items={cerrados}   title="Finalizados" onActivar={handleActivar} onReactivar={handleReactivar} onLoad={load} onEliminar={handleEliminar} />
          </>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent title="Nuevo contrato" description="Un inmueble principal y, si hace falta, inmuebles adicionales (garaje, trastero…) bajo el mismo arrendatario" className="max-w-3xl">
          <div className="flex gap-5">
            <div className="flex-1 min-w-0">
          <div className="flex gap-5 mb-4 border-b border-[#30363d]">
            {([['contrato', 'Datos del contrato'], ['renta', 'Renta y facturación']] as const).map(([id, label]) => (
              <button key={id} type="button" onClick={() => setDialogTab(id)}
                className="px-0.5 pb-2.5 text-[14px] font-medium transition-colors"
                style={{
                  color: dialogTab === id ? '#e6edf3' : '#8b949e',
                  borderBottom: dialogTab === id ? '2px solid #58a6ff' : '2px solid transparent',
                  background: 'transparent',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Las dos pestañas están siempre montadas (apiladas en la misma
              celda de un grid, la inactiva oculta con visibility) para que el
              diálogo no cambie de alto al alternar — mismo patrón que Inmuebles. */}
          <div className="grid">
            <div style={{ gridArea: '1 / 1', visibility: dialogTab === 'contrato' ? 'visible' : 'hidden', pointerEvents: dialogTab === 'contrato' ? 'auto' : 'none' }}>
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-4">
                  <Select label="Tipo de contrato" value={form.tipo} onChange={e => setForm(f => ({ ...f, tipo: e.target.value }))}>
                    <SelectOption value="vivienda_habitual">Vivienda habitual</SelectOption>
                    <SelectOption value="temporada">Temporada</SelectOption>
                    <SelectOption value="uso_distinto">Uso distinto (LAU)</SelectOption>
                    <SelectOption value="garaje">Garaje / trastero</SelectOption>
                    <SelectOption value="otro">Otro</SelectOption>
                  </Select>
                  <Select label="Forma de pago" value={form.forma_pago} onChange={e => setForm(f => ({ ...f, forma_pago: e.target.value }))}>
                    <SelectOption value="transferencia">Transferencia</SelectOption>
                    <SelectOption value="recibo">Domiciliación (recibo)</SelectOption>
                    <SelectOption value="efectivo">Efectivo</SelectOption>
                    <SelectOption value="bizum">Bizum</SelectOption>
                  </Select>
                </div>

                <Select label="Inmueble" required value={form.inmueble_id}
                  onChange={e => {
                    const val = e.target.value;
                    const inm = inmueblesList.find(i => String(i.id) === val);
                    setForm(f => ({
                      ...f,
                      inmueble_id: val,
                      inmuebles_adicionales: f.inmuebles_adicionales.filter(id => String(id) !== val),
                      tipo_documento_fiscal: inm?.uso_fiscal === 'no_vivienda' ? 'factura' : 'recibo',
                    }));
                  }}
                  error={errors.inmueble_id}
                >
                  <option value="">— Selecciona inmueble —</option>
                  {inmueblesList.map(i => (
                    <SelectOption key={i.id} value={String(i.id)}>
                      {i.codigo} — {i.nombre ?? i.direccion}
                    </SelectOption>
                  ))}
                </Select>

                <InmueblesAdicionalesField
                  inmueblesList={inmueblesList}
                  principalId={form.inmueble_id}
                  value={form.inmuebles_adicionales}
                  onChange={next => setForm(f => ({ ...f, inmuebles_adicionales: next }))}
                />

                <Select label="Arrendatario" required value={form.arrendatario_id}
                  onChange={e => {
                    const id = e.target.value;
                    const arr = arrList.find(a => String(a.id) === id);
                    setForm(f => ({
                      ...f, arrendatario_id: id,
                      iva_pct: arr?.iva_defecto != null ? String(arr.iva_defecto / 100) : f.iva_pct,
                      retencion_pct: arr?.retencion_defecto != null ? String(arr.retencion_defecto / 100) : f.retencion_pct,
                    }));
                  }}
                  error={errors.arrendatario_id}
                >
                  <option value="">— Selecciona arrendatario —</option>
                  {arrList.map(a => (
                    <SelectOption key={a.id} value={String(a.id)}>
                      {a.nombre} {a.nif ? `(${a.nif})` : ''}
                    </SelectOption>
                  ))}
                </Select>

                <div className="grid grid-cols-2 gap-4">
                  <Input label="Fecha de inicio" required type="date" value={form.fecha_inicio}
                    onChange={e => setForm(f => ({ ...f, fecha_inicio: e.target.value }))} error={errors.fecha_inicio} />
                  <Input label="Fecha fin prevista" type="date" value={form.fecha_fin_prevista}
                    onChange={e => setForm(f => ({ ...f, fecha_fin_prevista: e.target.value }))} />
                </div>

                <Textarea label="Notas" value={form.notas} onChange={e => setForm(f => ({ ...f, notas: e.target.value }))} rows={2} />
              </div>
            </div>

            <div style={{ gridArea: '1 / 1', visibility: dialogTab === 'renta' ? 'visible' : 'hidden', pointerEvents: dialogTab === 'renta' ? 'auto' : 'none' }}>
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-4">
                  <MoneyInput label="Renta mensual (€)" required
                    value={form.renta_euros}
                    onChange={v => setForm(f => ({ ...f, renta_euros: v }))}
                    error={errors.renta_euros} placeholder="800,00" />
                  <Select label="Tipo de documento" value={form.tipo_documento_fiscal}
                    onChange={e => setForm(f => ({ ...f, tipo_documento_fiscal: e.target.value }))}>
                    <SelectOption value="recibo">Recibo (sin IVA)</SelectOption>
                    <SelectOption value="factura">Factura (con IVA)</SelectOption>
                  </Select>
                </div>

                <RepartoRentaField
                  inmueblesList={inmueblesList}
                  ids={idsInmueblesContrato(form.inmueble_id, form.inmuebles_adicionales)}
                  rentaTotalEuros={form.renta_euros}
                  reparto={form.reparto}
                  onChange={next => setForm(f => ({ ...f, reparto: next }))}
                />

                {form.tipo_documento_fiscal === 'factura' && (
                  <div className="grid grid-cols-2 gap-4">
                    <Input label="IVA (%)" type="number" min="0" max="21" step="0.1"
                      value={form.iva_pct}
                      onChange={e => setForm(f => ({ ...f, iva_pct: e.target.value }))}
                      placeholder="21" />
                    <Input label="Retención (%)" type="number" min="0" max="100" step="0.1"
                      value={form.retencion_pct}
                      onChange={e => setForm(f => ({ ...f, retencion_pct: e.target.value }))}
                      hint="19 % habitual si el inquilino es empresario" />
                  </div>
                )}

                <Input label="Día de vencimiento" type="number" min="1" max="28"
                  value={form.dia_vencimiento}
                  onChange={e => setForm(f => ({ ...f, dia_vencimiento: e.target.value }))} />

                {cuentasList.length > 0 && (
                  <Select label="Cuenta de cobro" value={form.cuenta_bancaria_id}
                    onChange={e => setForm(f => ({ ...f, cuenta_bancaria_id: e.target.value }))}>
                    <option value="">— Cuenta predeterminada del titular —</option>
                    {cuentasList.map(c => (
                      <SelectOption key={c.id} value={String(c.id)}>{c.alias} — {formatIban(c.iban)}</SelectOption>
                    ))}
                  </Select>
                )}
              </div>
            </div>
          </div>
            </div>

            {/* Panel vertical de acciones — separado del formulario por una
                línea con relieve (sombra interior clara + oscura). */}
            <div
              className="flex w-40 shrink-0 flex-col gap-3 pl-5"
              style={{
                borderLeft: '1px solid #30363d',
                boxShadow: 'inset 2px 0 2px -1px rgba(0,0,0,0.5), inset 1px 0 0 rgba(255,255,255,0.04)',
                paddingTop: '28px',
              }}
            >
              <span className="block w-full text-center text-[11px] font-semibold uppercase tracking-widest text-[#484f58]">
                Acciones
              </span>
              <p className="text-[13px] text-[#484f58]">
                Guarda primero el contrato para anexar documentos, registrar la fianza o generar facturas.
              </p>
            </div>
          </div>

          {saveError && (
            <div className="mt-4 rounded-md border border-[#f85149]/40 bg-[#f85149]/10 px-4 py-3 text-[15px] text-[#f85149]">
              {saveError}
            </div>
          )}
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">Cancelar</Button></DialogClose>
            <Button size="sm" variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Guardando…' : 'Crear contrato'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Tabla de contratos ────────────────────────────────────────

// Color de fondo de cada tarjeta según el estado del contrato — activo en
// verde, pendiente en ámbar, resuelto (incumplimiento) en rojo; borrador,
// finalizado y cancelado quedan neutros, como el archivado de Inmuebles.
const ESTADO_BG: Record<string, string | null> = {
  borrador:         null,
  pendiente_inicio: '#d29922',
  activo:           '#3fb950',
  finalizado:       '#8957e5',
  resuelto:         '#f85149',
  cancelado:        null,
};

function hexAlpha(hex: string, alpha: number) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function ContratoCard({
  c, onActivar, onReactivar, onLoad, onEliminar,
}: {
  c: ContratoItem;
  onActivar: (id: number) => void;
  onReactivar?: (id: number) => void;
  onLoad: () => void;
  onEliminar: (item: ContratoItem) => void;
}) {
  const bg = ESTADO_BG[c.estado] ?? null;
  const atenuado = c.estado === 'finalizado' || c.estado === 'cancelado';

  return (
    <EditarContratoBtn
      item={c}
      onDone={onLoad}
      trigger={open => (
        <div
          role="button"
          tabIndex={0}
          onClick={open}
          onKeyDown={e => { if (e.key === 'Enter') open(); }}
          title={ESTADO_LABEL[c.estado] ?? c.estado}
          className={`flex cursor-pointer flex-col gap-3 rounded-lg border transition-colors ${atenuado ? 'opacity-60' : 'hover:brightness-110'}`}
          style={{
            padding: '18px 20px',
            backgroundColor: bg ? hexAlpha(bg, 0.16) : '#161b22',
            borderColor:      bg ? hexAlpha(bg, 0.45) : '#30363d',
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-mono text-[12.5px] text-[#484f58]">{c.codigo}</p>
              <p className="flex items-center gap-1.5 truncate text-[16px] font-semibold leading-tight text-[#e6edf3]">
                <span className="truncate">{c.inmueble_nombre ?? '—'}</span>
                {c.inmuebles_extra && (
                  <span title={c.inmuebles_extra}>
                    <Badge variant="muted">+{c.inmuebles_extra.split(', ').length}</Badge>
                  </span>
                )}
              </p>
            </div>
            <Badge variant="muted" className="shrink-0">{TIPO_LABEL[c.tipo] ?? c.tipo}</Badge>
          </div>

          <p className="truncate text-[14px] text-[#8b949e]">{c.arrendatario_nombre ?? '—'}</p>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[13.5px] text-[#8b949e]">
              <Calendar size={12} className="opacity-50" />
              {fDate(c.fecha_inicio)}
              {(c.fecha_fin_prevista || c.fecha_fin_real) && (
                <><ArrowRight size={11} />{fDate(c.fecha_fin_real ?? c.fecha_fin_prevista)}</>
              )}
            </div>
            <p className="text-[14px] font-medium tabular-nums text-[#e6edf3] shrink-0">
              {c.renta_importe != null ? `${eurMc(c.renta_importe)}/mes` : '—'}
            </p>
          </div>

          {/* Franja de acciones — no abre el formulario */}
          <div
            className="mt-auto flex items-center justify-end gap-1 border-t pt-2.5"
            style={{ borderColor: bg ? hexAlpha(bg, 0.25) : '#21262d' }}
            onClick={e => e.stopPropagation()}
          >
            {c.estado === 'pendiente_inicio' && (
              <button onClick={() => onActivar(c.id)} title="Activar" className="flex h-6 w-6 items-center justify-center rounded text-[#3fb950] hover:bg-[#3fb950]/10">
                <PlayCircle size={15} />
              </button>
            )}
            {(c.estado === 'finalizado' || c.estado === 'cancelado') && onReactivar && (
              <button onClick={() => onReactivar(c.id)} title="Reactivar contrato" className="flex h-6 w-6 items-center justify-center rounded text-[#8b949e] hover:bg-[#58a6ff]/10 hover:text-[#58a6ff]">
                <RotateCcw size={14} />
              </button>
            )}
            {c.estado === 'activo' && <FinalizarBtn id={c.id} onDone={onLoad} />}
            <button onClick={() => onEliminar(c)} title="Eliminar definitivamente" className="flex h-6 w-6 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
              <Trash2 size={15} />
            </button>
          </div>
        </div>
      )}
    />
  );
}

function ContratoGrid({
  items, title, onActivar, onReactivar, onLoad, onEliminar, grouped,
}: {
  items:        ContratoItem[];
  title:        string;
  onActivar:    (id: number) => void;
  onReactivar?: (id: number) => void;
  onLoad:       () => void;
  onEliminar:   (item: ContratoItem) => void;
  grouped?:     boolean;
}) {
  if (items.length === 0) return null;

  const sorted = [...items].sort((a, b) =>
    (a.arrendatario_nombre ?? '').localeCompare(b.arrendatario_nombre ?? '', 'es') ||
    a.fecha_inicio.localeCompare(b.fecha_inicio));

  // Agrupar por arrendatario cuando se pide, para ver de un vistazo si un
  // mismo inquilino tiene varios contratos (p. ej. vivienda + garaje).
  const groups: { key: string; nombre: string; contratos: ContratoItem[] }[] = [];
  if (grouped) {
    const seen = new Map<string, number>();
    for (const c of sorted) {
      const key = String(c.arrendatario_id ?? c.arrendatario_nombre ?? '__sin__');
      if (!seen.has(key)) { seen.set(key, groups.length); groups.push({ key, nombre: c.arrendatario_nombre ?? '—', contratos: [] }); }
      groups[seen.get(key)!].contratos.push(c);
    }
  }

  const gridStyle: React.CSSProperties = {
    paddingLeft: '32px', paddingRight: '27px',
    gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
  };

  return (
    <section>
      <h3 className="py-2.5 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] border-b border-[#21262d]" style={{ paddingLeft: '32px' }}>
        {title} ({items.length})
      </h3>
      {grouped ? (
        <div className="flex flex-col gap-1 pb-4" style={{ paddingTop: '24px' }}>
          {groups.map(g => (
            <div key={g.key}>
              {g.contratos.length > 1 && (
                <div className="flex items-center gap-3" style={{ padding: '14px 27px 8px 32px' }}>
                  <span className="text-[15px] font-semibold text-[#e6edf3]">{g.nombre}</span>
                  <span className="text-[14px] text-[#484f58]">
                    {g.contratos.length} contratos · {eurMc(g.contratos.reduce((s, c) => s + (c.renta_importe ?? 0), 0))}/mes
                  </span>
                </div>
              )}
              <div className="grid gap-3" style={gridStyle}>
                {g.contratos.map(c => (
                  <ContratoCard key={c.id} c={c} onActivar={onActivar} onReactivar={onReactivar} onLoad={onLoad} onEliminar={onEliminar} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-3 pb-4" style={{ ...gridStyle, paddingTop: '24px' }}>
          {sorted.map(c => (
            <ContratoCard key={c.id} c={c} onActivar={onActivar} onReactivar={onReactivar} onLoad={onLoad} onEliminar={onEliminar} />
          ))}
        </div>
      )}
    </section>
  );
}

function FinalizarBtn({ id, onDone }: { id: number; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [motivo, setMotivo] = useState('');

  async function confirm() {
    try {
      await api.finalizar(id, motivo || undefined);
      setOpen(false); onDone();
    } catch (e) { console.error(e); }
  }

  return (
    <>
      <button onClick={() => setOpen(true)} title="Finalizar" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
        <XCircle size={16} />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Finalizar contrato" description="El contrato pasará a estado Finalizado">
          <Textarea label="Motivo (opcional)" value={motivo} onChange={e => setMotivo(e.target.value)} rows={2} placeholder="Acuerdo mutuo, fin de plazo…" />
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">Cancelar</Button></DialogClose>
            <Button size="sm" variant="danger" onClick={confirm}>Finalizar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function EditarContratoBtn({
  item, onDone, trigger,
}: {
  item: ContratoItem;
  onDone: () => void;
  trigger: (open: () => void) => React.ReactNode;
}) {
  const esCerrado = item.estado === 'finalizado' || item.estado === 'cancelado';
  const { activoId } = useTitular();
  const [open, setOpen] = useState(false);
  const [dialogTab, setDialogTab] = useState<'contrato' | 'renta'>('contrato');
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editableCompleto, setEditableCompleto] = useState(true);
  const [inmueblesList, setInmueblesList] = useState<Inmueble[]>([]);
  const [arrList, setArrList] = useState<Arrendatario[]>([]);
  const [cuentasList, setCuentasList] = useState<CuentaBancaria[]>([]);
  const [corrigiendoRenta, setCorrigiendoRenta] = useState(false);
  const [correccionEuros, setCorreccionEuros] = useState('');
  const [form, setForm] = useState({
    tipo:               'vivienda_habitual',
    fecha_inicio:       '',
    fecha_fin_prevista: '',
    inmueble_id:        '',
    inmuebles_adicionales: [] as number[],
    reparto:            {} as Record<number, string>,
    arrendatario_id:    '',
    renta_euros:        '',
    dia_vencimiento:    '5',
    plazo_pago_dias:    '7',
    forma_pago:         'transferencia',
    tipo_documento_fiscal: 'recibo',
    iva_pct:            '0',
    retencion_pct:      '0',
    cuenta_bancaria_id: '',
    notas:              '',
  });

  async function openDialog() {
    setOpen(true);
    setDialogTab('contrato');
    setLoaded(false);
    try {
      const [detalle, inm, arr, cuentasRes] = await Promise.all([
        api.obtener(item.id) as Promise<any>,
        apiInm.listar(null),
        apiArr.listar(),
        activoId ? apiCuentas.listar(activoId) : Promise.resolve([]),
      ]);
      setInmueblesList(inm);
      setArrList(arr.filter(a => a.estado === 'activo'));
      setCuentasList(cuentasRes);
      setEditableCompleto(!!detalle.editable_completo);
      setForm({
        tipo:               detalle.tipo ?? 'vivienda_habitual',
        fecha_inicio:       detalle.fecha_inicio ?? '',
        fecha_fin_prevista: detalle.fecha_fin_prevista ?? '',
        inmueble_id:        detalle.inmueble_id != null ? String(detalle.inmueble_id) : '',
        inmuebles_adicionales: detalle.inmuebles_adicionales ?? [],
        reparto: Object.fromEntries(
          ((detalle.reparto_inmuebles ?? []) as { inmueble_id: number; importe: number | null }[])
            .filter(r => r.importe != null)
            .map(r => [r.inmueble_id, String(r.importe as number / 1000)]),
        ),
        arrendatario_id:    detalle.arrendatario_id != null ? String(detalle.arrendatario_id) : '',
        renta_euros:        detalle.renta_importe != null ? String(detalle.renta_importe / 1000) : '',
        dia_vencimiento:    String(detalle.dia_vencimiento ?? 5),
        plazo_pago_dias:    String(detalle.plazo_pago_dias ?? 7),
        forma_pago:         detalle.forma_pago ?? 'transferencia',
        tipo_documento_fiscal: detalle.tipo_documento_fiscal ?? 'recibo',
        iva_pct:            String((detalle.iva_defecto ?? 0) / 100),
        retencion_pct:      String((detalle.retencion_defecto ?? 0) / 100),
        cuenta_bancaria_id: detalle.cuenta_bancaria_id != null ? String(detalle.cuenta_bancaria_id) : '',
        notas:              detalle.notas ?? '',
      });
      setLoaded(true);
    } catch (e: any) {
      setOpen(false);
      await message(e?.mensaje ?? String(e), { title: 'No se pudo cargar el contrato', kind: 'error' });
    }
  }

  async function handleCorregirRenta() {
    const importe = Math.round(parseFloat(correccionEuros || '0') * 1000);
    if (!importe || importe <= 0) return;
    try {
      await api.corregir_renta(item.id, importe);
      setCorrigiendoRenta(false);
      setForm(f => ({ ...f, renta_euros: correccionEuros }));
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo corregir', kind: 'error' });
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      await api.actualizar_basico(item.id, {
        tipo:               form.tipo,
        fecha_inicio:       form.fecha_inicio,
        fecha_fin_prevista: form.fecha_fin_prevista || null,
        inmueble_id:        Number(form.inmueble_id),
        inmuebles_adicionales: form.inmuebles_adicionales,
        reparto_inmuebles:  construirReparto(idsInmueblesContrato(form.inmueble_id, form.inmuebles_adicionales), form.reparto),
        arrendatario_id:    Number(form.arrendatario_id),
        renta_importe:      Math.round(parseFloat(form.renta_euros || '0') * 1000),
        dia_vencimiento:    Number(form.dia_vencimiento),
        plazo_pago_dias:    Number(form.plazo_pago_dias),
        forma_pago:         form.forma_pago,
        tipo_documento_fiscal: form.tipo_documento_fiscal,
        iva_defecto:        Math.round(parseFloat(form.iva_pct || '0') * 100),
        retencion_defecto:  Math.round(parseFloat(form.retencion_pct || '0') * 100),
        cuenta_bancaria_id:  form.cuenta_bancaria_id ? Number(form.cuenta_bancaria_id) : null,
        notas:               form.notas || null,
      });
      setOpen(false);
      onDone();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar', kind: 'error' });
    } finally { setSaving(false); }
  }

  return (
    <>
      {trigger(openDialog)}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={`Editar ${item.codigo}`} description="Mientras no haya facturas emitidas se puede corregir todo, como en el alta" className="max-w-3xl">
          {!loaded ? (
            <div className="py-8 text-center text-[15px] text-[#484f58]">Cargando…</div>
          ) : (
            <>
              {esCerrado && (
                <div className="mb-4 rounded-md border border-[#8957e5]/40 bg-[#8957e5]/10 px-3 py-2.5 text-[15px] text-[#8957e5]">
                  Este contrato está {item.estado === 'cancelado' ? 'cancelado' : 'finalizado'} y es de solo lectura. Para editarlo, reactívalo primero.
                </div>
              )}
              {!esCerrado && !editableCompleto && (
                <div className="mb-4 rounded-md border border-[#d29922]/40 bg-[#d29922]/10 px-3 py-2.5 text-[15px] text-[#d29922]">
                  Este contrato ya tiene facturas emitidas. El tipo, el inmueble, el arrendatario, la fecha de inicio, la renta, el tipo de documento, el IVA y la retención quedan bloqueados para no afectar a los documentos ya creados.
                </div>
              )}

              <div className="flex gap-5">
                <div className="flex-1 min-w-0">
                  <div className="flex gap-5 mb-4 border-b border-[#30363d]">
                    {([['contrato', 'Datos del contrato'], ['renta', 'Renta y facturación']] as const).map(([id, label]) => (
                      <button key={id} type="button" onClick={() => setDialogTab(id)}
                        className="px-0.5 pb-2.5 text-[14px] font-medium transition-colors"
                        style={{
                          color: dialogTab === id ? '#e6edf3' : '#8b949e',
                          borderBottom: dialogTab === id ? '2px solid #58a6ff' : '2px solid transparent',
                          background: 'transparent',
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <fieldset disabled={esCerrado} style={{ all: 'unset', display: 'contents' }}>
                  <div className="grid">
                    <div style={{ gridArea: '1 / 1', visibility: dialogTab === 'contrato' ? 'visible' : 'hidden', pointerEvents: dialogTab === 'contrato' ? 'auto' : 'none' }}>
                      <div className="flex flex-col gap-4">
                        <div className="grid grid-cols-2 gap-4">
                          <Select label="Tipo de contrato" value={form.tipo} disabled={!editableCompleto}
                            onChange={e => setForm(f => ({ ...f, tipo: e.target.value }))}>
                            <SelectOption value="vivienda_habitual">Vivienda habitual</SelectOption>
                            <SelectOption value="temporada">Temporada</SelectOption>
                            <SelectOption value="uso_distinto">Uso distinto (LAU)</SelectOption>
                            <SelectOption value="garaje">Garaje / trastero</SelectOption>
                            <SelectOption value="otro">Otro</SelectOption>
                          </Select>
                          <Select label="Forma de pago" value={form.forma_pago} onChange={e => setForm(f => ({ ...f, forma_pago: e.target.value }))}>
                            <SelectOption value="transferencia">Transferencia</SelectOption>
                            <SelectOption value="recibo">Domiciliación (recibo)</SelectOption>
                            <SelectOption value="efectivo">Efectivo</SelectOption>
                            <SelectOption value="bizum">Bizum</SelectOption>
                          </Select>
                        </div>

                        <Select label="Inmueble" value={form.inmueble_id} disabled={!editableCompleto}
                          onChange={e => {
                            const val = e.target.value;
                            setForm(f => ({ ...f, inmueble_id: val, inmuebles_adicionales: f.inmuebles_adicionales.filter(id => String(id) !== val) }));
                          }}>
                          <option value="">— Selecciona inmueble —</option>
                          {inmueblesList.map(i => (
                            <SelectOption key={i.id} value={String(i.id)}>{i.codigo} — {i.nombre ?? i.direccion}</SelectOption>
                          ))}
                        </Select>

                        <InmueblesAdicionalesField
                          inmueblesList={inmueblesList}
                          principalId={form.inmueble_id}
                          value={form.inmuebles_adicionales}
                          onChange={next => setForm(f => ({ ...f, inmuebles_adicionales: next }))}
                        />

                        <Select label="Arrendatario" value={form.arrendatario_id} disabled={!editableCompleto}
                          onChange={e => setForm(f => ({ ...f, arrendatario_id: e.target.value }))}>
                          <option value="">— Selecciona arrendatario —</option>
                          {arrList.map(a => (
                            <SelectOption key={a.id} value={String(a.id)}>{a.nombre} {a.nif ? `(${a.nif})` : ''}</SelectOption>
                          ))}
                        </Select>

                        <div className="grid grid-cols-2 gap-4">
                          <Input label="Fecha de inicio" type="date" value={form.fecha_inicio} disabled={!editableCompleto}
                            onChange={e => setForm(f => ({ ...f, fecha_inicio: e.target.value }))} />
                          <Input label="Fecha fin prevista" type="date" value={form.fecha_fin_prevista}
                            onChange={e => setForm(f => ({ ...f, fecha_fin_prevista: e.target.value }))} />
                        </div>

                        <Textarea label="Notas" value={form.notas} onChange={e => setForm(f => ({ ...f, notas: e.target.value }))} rows={2} />
                      </div>
                    </div>

                    <div style={{ gridArea: '1 / 1', visibility: dialogTab === 'renta' ? 'visible' : 'hidden', pointerEvents: dialogTab === 'renta' ? 'auto' : 'none' }}>
                      <div className="flex flex-col gap-4">
                        <div className="grid grid-cols-2 gap-4">
                          <div className="flex flex-col gap-1">
                            <MoneyInput label="Renta mensual (€)" value={form.renta_euros} disabled={!editableCompleto}
                              onChange={v => setForm(f => ({ ...f, renta_euros: v }))} />
                            {!editableCompleto && !corrigiendoRenta && (
                              <button type="button" onClick={() => { setCorreccionEuros(form.renta_euros); setCorrigiendoRenta(true); }}
                                className="text-[13px] text-[#d29922] hover:underline self-start">
                                ¿Importe incorrecto? Corregir dato
                              </button>
                            )}
                            {!editableCompleto && corrigiendoRenta && (
                              <div className="flex items-end gap-2 mt-1">
                                <div className="flex-1">
                                  <MoneyInput label="Renta correcta (€)" value={correccionEuros}
                                    onChange={v => setCorreccionEuros(v)} />
                                </div>
                                <Button size="sm" variant="primary" type="button" onClick={handleCorregirRenta}>Aplicar</Button>
                                <Button size="sm" variant="secondary" type="button" onClick={() => setCorrigiendoRenta(false)}>Cancelar</Button>
                              </div>
                            )}
                          </div>
                          <Select label="Tipo de documento" value={form.tipo_documento_fiscal} disabled={!editableCompleto}
                            onChange={e => setForm(f => ({ ...f, tipo_documento_fiscal: e.target.value }))}>
                            <SelectOption value="recibo">Recibo (sin IVA)</SelectOption>
                            <SelectOption value="factura">Factura (con IVA)</SelectOption>
                          </Select>
                        </div>

                        <RepartoRentaField
                          inmueblesList={inmueblesList}
                          ids={idsInmueblesContrato(form.inmueble_id, form.inmuebles_adicionales)}
                          rentaTotalEuros={form.renta_euros}
                          reparto={form.reparto}
                          onChange={next => setForm(f => ({ ...f, reparto: next }))}
                        />

                        {form.tipo_documento_fiscal === 'factura' && (
                          <div className="grid grid-cols-2 gap-4">
                            <Input label="IVA (%)" type="number" min="0" max="21" step="0.1" value={form.iva_pct} disabled={!editableCompleto}
                              onChange={e => setForm(f => ({ ...f, iva_pct: e.target.value }))} />
                            <Input label="Retención (%)" type="number" min="0" max="100" step="0.1" value={form.retencion_pct} disabled={!editableCompleto}
                              onChange={e => setForm(f => ({ ...f, retencion_pct: e.target.value }))} />
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-4">
                          <Input label="Día de vencimiento" type="number" min="1" max="28" value={form.dia_vencimiento}
                            onChange={e => setForm(f => ({ ...f, dia_vencimiento: e.target.value }))} />
                          <Input label="Plazo de pago (días)" type="number" min="0" value={form.plazo_pago_dias}
                            onChange={e => setForm(f => ({ ...f, plazo_pago_dias: e.target.value }))} />
                        </div>
                        <Select label="Cuenta de cobro" value={form.cuenta_bancaria_id}
                          onChange={e => setForm(f => ({ ...f, cuenta_bancaria_id: e.target.value }))}>
                          <option value="">— Cuenta predeterminada del titular —</option>
                          {cuentasList.map(c => (
                            <SelectOption key={c.id} value={String(c.id)}>{c.alias} — {formatIban(c.iban)}</SelectOption>
                          ))}
                        </Select>
                      </div>
                    </div>
                  </div>
                  </fieldset>
                </div>

                {/* Panel vertical de acciones — separado del formulario por una
                    línea con relieve (sombra interior clara + oscura). */}
                <div
                  className="flex w-40 shrink-0 flex-col pl-5"
                  style={{
                    borderLeft: '1px solid #30363d',
                    boxShadow: 'inset 2px 0 2px -1px rgba(0,0,0,0.5), inset 1px 0 0 rgba(255,255,255,0.04)',
                    paddingTop: '28px',
                    gap: '20px',
                  }}
                >
                  <span className="block w-full text-center text-[11px] font-semibold uppercase tracking-widest text-[#484f58]">
                    Acciones
                  </span>
                  <DocumentosBtn entidadTipo="contrato" entidadId={item.id} size="lg" />
                  <div className="flex flex-col" style={{ gap: '20px', ...(esCerrado ? { pointerEvents: 'none', opacity: 0.3 } : {}) }}>
                    <FianzaBtn contratoId={item.id} />
                    <RevisionRentaBtn contratoId={item.id} rentaActual={item.renta_importe} fechaReferencia={item.fecha_firma ?? item.fecha_inicio} onDone={onDone} />
                    {item.estado === 'activo' && (
                      <GenerarFacturaBtn contratoId={item.id} recibeFactura={item.arrendatario_recibe_factura ?? true} onDone={onDone} />
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">{esCerrado ? 'Cerrar' : 'Cancelar'}</Button></DialogClose>
            {!esCerrado && (
              <Button size="sm" variant="primary" onClick={handleSave} disabled={saving || !loaded}>
                {saving ? 'Guardando…' : 'Guardar cambios'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const MESES_LARGOS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** Formatea "AAAA-MM" a "mes de AAAA" (p. ej. "octubre de 2026"). */
function mesLargo(mesStr: string): string {
  const [anio, mes] = mesStr.split('-').map(Number);
  return `${MESES_LARGOS[mes - 1]} de ${anio}`;
}

function FacturarEnBloqueBtn({ contratosActivos, onDone }: { contratosActivos: ContratoItem[]; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [mes, setMes] = useState(() => new Date().toISOString().slice(0, 7));
  const [seleccion, setSeleccion] = useState<Set<number>>(new Set());
  const [procesando, setProcesando] = useState(false);
  const [resultados, setResultados] = useState<{ id: number; codigo: string; ok: boolean; mensaje: string }[] | null>(null);

  function openDialog() {
    setOpen(true);
    setMes(new Date().toISOString().slice(0, 7));
    setSeleccion(new Set(contratosActivos.filter(c => c.arrendatario_recibe_factura !== false).map(c => c.id)));
    setResultados(null);
  }

  function toggle(id: number) {
    setSeleccion(s => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSeleccion(s => s.size === contratosActivos.length ? new Set() : new Set(contratosActivos.map(c => c.id)));
  }

  async function handleGenerar() {
    const ok = await confirm(
      `Se va a facturar el mes de ${mesLargo(mes)} para ${seleccion.size} contrato${seleccion.size !== 1 ? 's' : ''}.`,
      { title: 'Facturar en bloque', kind: 'info' },
    );
    if (!ok) return;

    const desde = `${mes}-01`;
    const hasta = finDeMes(mes);
    setProcesando(true);
    const res: { id: number; codigo: string; ok: boolean; mensaje: string }[] = [];
    for (const c of contratosActivos) {
      if (!seleccion.has(c.id)) continue;
      try {
        const factura = await apiFac.crear_borrador(c.id, desde, hasta);
        res.push({ id: c.id, codigo: c.codigo, ok: true, mensaje: `Borrador ${factura.codigo} creado` });
      } catch (e: any) {
        res.push({ id: c.id, codigo: c.codigo, ok: false, mensaje: e?.mensaje ?? String(e) });
      }
    }
    setResultados(res);
    setProcesando(false);
    onDone();
  }

  return (
    <>
      <Button size="sm" variant="secondary" onClick={openDialog} disabled={contratosActivos.length === 0}>
        <Receipt size={15} /> Facturar en bloque
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Facturar en bloque" description="Crea un borrador por cada contrato para el mismo período. Revísalos, añade líneas si hace falta y emítelos desde Facturación." className="max-w-4xl">
          {!resultados ? (
            <div className="flex flex-col gap-4">
              <Input label="Mes a facturar" type="month" value={mes} onChange={e => setMes(e.target.value)} />
              <div className="flex items-center justify-between">
                <p className="text-[14px] font-medium text-[#8b949e]">
                  Contratos activos ({seleccion.size}/{contratosActivos.length})
                </p>
                <button onClick={toggleAll} className="text-[14px] text-[#58a6ff] hover:underline">
                  {seleccion.size === contratosActivos.length ? 'Deseleccionar todos' : 'Seleccionar todos'}
                </button>
              </div>
              <div className="rounded-md border border-[#30363d] divide-y divide-[#21262d] max-h-80 overflow-y-auto" style={{ padding: '8px 12px' }}>
                {contratosActivos.map(c => {
                  const sinFactura = c.arrendatario_recibe_factura === false;
                  return (
                    <label key={c.id} className={`flex items-center gap-3 px-3 py-2.5 text-[15px] cursor-pointer hover:bg-[#161b22] ${sinFactura ? 'opacity-50' : ''}`}>
                      <input type="checkbox" checked={seleccion.has(c.id)} onChange={() => toggle(c.id)} className="accent-[#58a6ff]" />
                      <span className="font-mono text-[#8b949e]">{c.codigo}</span>
                      <span className="text-[#e6edf3] flex-1 truncate">{c.inmueble_nombre ?? '—'}</span>
                      <span className="text-[#8b949e] truncate w-[22.5rem] text-right">
                        {c.arrendatario_nombre ?? '—'}
                        {sinFactura && <span className="ml-2 text-[12px] text-[#d29922]">(sin factura)</span>}
                      </span>
                      <span className="text-[#e6edf3] font-medium tabular-nums w-24 text-right">{c.renta_importe != null ? eurMc(c.renta_importe) : '—'}</span>
                    </label>
                  );
                })}
              </div>
              {seleccion.size > 0 && (() => {
                const total = contratosActivos
                  .filter(c => seleccion.has(c.id) && c.renta_importe != null)
                  .reduce((s, c) => s + c.renta_importe!, 0);
                return (
                  <div className="flex items-center justify-between rounded-md bg-[#161b22] border border-[#30363d] px-4 py-2.5 text-[15px]">
                    <span className="text-[#8b949e]">Total seleccionado ({seleccion.size} contrato{seleccion.size !== 1 ? 's' : ''})</span>
                    <span className="font-medium tabular-nums text-[#e6edf3]">{eurMc(total)}/mes</span>
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-[15px] text-[#8b949e]">
                {resultados.filter(r => r.ok).length} de {resultados.length} borradores creados. Ábrelos en Facturación para revisarlos y emitirlos.
              </p>
              <div className="rounded-md border border-[#30363d] divide-y divide-[#21262d] max-h-80 overflow-y-auto" style={{ padding: '8px 12px' }}>
                {resultados.map(r => (
                  <div key={r.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-[15px]">
                    <span className="font-mono text-[#8b949e] shrink-0">{r.codigo}</span>
                    <span className={`text-right ${r.ok ? 'text-[#3fb950]' : 'text-[#f85149]'}`}>{r.mensaje}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">Cerrar</Button></DialogClose>
            {!resultados && (
              <Button size="sm" variant="primary" onClick={handleGenerar} disabled={seleccion.size === 0 || procesando}>
                {procesando ? 'Creando…' : `Crear ${seleccion.size} borrador${seleccion.size !== 1 ? 'es' : ''}`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function GenerarFacturaBtn({ contratoId, recibeFactura, onDone }: { contratoId: number; recibeFactura: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [mes, setMes] = useState(() => new Date().toISOString().slice(0, 7));
  const [saving, setSaving] = useState(false);

  async function handleGenerar() {
    const desde = `${mes}-01`;
    const hasta = finDeMes(mes);
    setSaving(true);
    try {
      const factura = await apiFac.crear_borrador(contratoId, desde, hasta);
      setOpen(false);
      await message(`Borrador ${factura.codigo} creado para el período ${desde} – ${hasta}. Ábrelo en Facturación para añadir líneas, elegir la fecha de emisión y emitirlo.`, { title: 'Borrador creado', kind: 'info' });
      onDone();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo crear el borrador', kind: 'error' });
    } finally { setSaving(false); }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title="Generar borrador de factura"
        className="flex flex-col items-center gap-1.5 rounded-md px-3 py-2.5 text-[12.5px] font-medium text-[#58a6ff] transition-colors hover:opacity-80"
      >
        <Receipt size={24} />
        <span>Factura</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Generar borrador de factura" description="Se creará un borrador de la renta para el período elegido; la fecha de emisión y las líneas se ajustan al emitirlo, desde Facturación">
          {!recibeFactura && (
            <div className="rounded-md border border-[#9e6a03]/40 bg-[#9e6a03]/10 px-4 py-2.5 text-[14px] text-[#d29922]">
              El arrendatario está marcado como <strong>sin facturación</strong>. Puedes crear el borrador igualmente si lo necesitas.
            </div>
          )}
          <Input label="Mes a facturar" type="month" value={mes} onChange={e => setMes(e.target.value)} />
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">Cancelar</Button></DialogClose>
            <Button size="sm" variant="primary" onClick={handleGenerar} disabled={saving}>
              {saving ? 'Creando…' : 'Crear borrador'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const TIPO_FIANZA_LABEL: Record<string, string> = {
  fianza_legal:       'Fianza legal',
  garantia_adicional: 'Garantía adicional',
  aval_bancario:      'Aval bancario',
  seguro_impago:      'Seguro de impago',
  otro:               'Otro',
};
const TIPO_MOV_LABEL: Record<string, string> = {
  recibida_inquilino:   'Recibida del inquilino',
  depositada_organismo: 'Depositada en organismo',
  recuperada_organismo: 'Recuperada del organismo',
  devuelta_inquilino:   'Devuelta al inquilino',
  retenida:             'Retenida',
};
const ESTADO_FIANZA_LABEL: Record<string, string> = {
  pendiente:  'Pendiente de cobro',
  recibida:   'Recibida',
  depositada: 'Depositada',
  devuelta:   'Devuelta',
  retenida:   'Retenida',
  cerrada:    'Cerrada',
};
const ESTADO_FIANZA_VARIANT: Record<string, 'ok'|'warn'|'default'|'muted'|'danger'> = {
  pendiente:  'warn',
  recibida:   'default',
  depositada: 'default',
  devuelta:   'muted',
  cerrada:    'ok',
};

function FianzaBtn({ contratoId }: { contratoId: number }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fianzasList, setFianzasList] = useState<FianzaListItem[]>([]);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [movimientos, setMovimientos] = useState<FianzaMovimientoItem[]>([]);
  const [nuevaOpen, setNuevaOpen] = useState(false);
  const [nuevaForm, setNuevaForm] = useState({ tipo: 'fianza_legal', importe_euros: '', mensualidades: '', notas: '' });
  const [movForm, setMovForm] = useState({ tipo: 'recibida_inquilino', fecha: new Date().toISOString().slice(0, 10), importe_euros: '', motivo: '' });
  const [saving, setSaving] = useState(false);

  const [editandoFianzaId, setEditandoFianzaId] = useState<number | null>(null);
  const [editFianzaForm, setEditFianzaForm] = useState({ tipo: 'fianza_legal', importe_euros: '', mensualidades: '', notas: '' });
  const [editandoMovId, setEditandoMovId] = useState<number | null>(null);
  const [editMovForm, setEditMovForm] = useState({ tipo: 'recibida_inquilino', fecha: '', importe_euros: '', motivo: '' });

  async function load() {
    setLoading(true);
    try { setFianzasList(await apiFianzas.listar_contrato(contratoId)); }
    catch (e) { console.error(e); }
    finally { setLoading(false); }
  }

  function openDialog() { setOpen(true); setExpandedId(null); setEditandoFianzaId(null); setEditandoMovId(null); load(); }

  async function toggleExpand(f: FianzaListItem) {
    if (expandedId === f.id) { setExpandedId(null); setEditandoFianzaId(null); setEditandoMovId(null); return; }
    setExpandedId(f.id);
    setEditandoFianzaId(null);
    setEditandoMovId(null);
    setMovForm(prev => ({ ...prev, importe_euros: (f.importe_pactado / 100).toFixed(2) }));
    try { setMovimientos(await apiFianzas.movimientos(f.id)); }
    catch (e) { console.error(e); }
  }

  function abrirEditarFianza(f: FianzaListItem) {
    setExpandedId(f.id);
    setEditandoMovId(null);
    setEditandoFianzaId(f.id);
    setEditFianzaForm({
      tipo: f.tipo,
      importe_euros: (f.importe_pactado / 100).toFixed(2),
      mensualidades: f.mensualidades != null ? String(f.mensualidades) : '',
      notas: f.notas ?? '',
    });
  }

  async function handleGuardarFianza(id: number) {
    if (!editFianzaForm.importe_euros || Number(editFianzaForm.importe_euros) <= 0) return;
    setSaving(true);
    try {
      await apiFianzas.actualizar(id, {
        tipo: editFianzaForm.tipo,
        importe_pactado: Math.round(parseFloat(editFianzaForm.importe_euros) * 100),
        mensualidades: editFianzaForm.mensualidades ? parseFloat(editFianzaForm.mensualidades) : null,
        notas: editFianzaForm.notas || null,
      });
      setEditandoFianzaId(null);
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar la fianza', kind: 'error' });
    } finally { setSaving(false); }
  }

  function abrirEditarMov(m: FianzaMovimientoItem) {
    setEditandoMovId(m.id);
    setEditMovForm({ tipo: m.tipo, fecha: m.fecha, importe_euros: (m.importe / 100).toFixed(2), motivo: m.motivo ?? '' });
  }

  async function handleGuardarMovimiento(fianzaId: number, movId: number) {
    if (!editMovForm.importe_euros || Number(editMovForm.importe_euros) <= 0) return;
    setSaving(true);
    try {
      await apiFianzas.actualizar_movimiento(movId, {
        tipo: editMovForm.tipo,
        fecha: editMovForm.fecha,
        importe: Math.round(parseFloat(editMovForm.importe_euros) * 100),
        motivo: editMovForm.motivo || null,
      });
      setEditandoMovId(null);
      setMovimientos(await apiFianzas.movimientos(fianzaId));
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar el movimiento', kind: 'error' });
    } finally { setSaving(false); }
  }

  async function handleEliminarFianza(f: FianzaListItem) {
    const ok = await confirm(
      `¿Eliminar la garantía "${TIPO_FIANZA_LABEL[f.tipo] ?? f.tipo}" y todos sus movimientos? Esta acción no se puede deshacer.`,
      { title: 'Eliminar garantía', kind: 'warning' },
    );
    if (!ok) return;
    setSaving(true);
    try {
      await apiFianzas.eliminar(f.id);
      if (expandedId === f.id) { setExpandedId(null); setMovimientos([]); }
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo eliminar la garantía', kind: 'error' });
    } finally { setSaving(false); }
  }

  async function handleEliminarMovimiento(fianzaId: number, movId: number) {
    const ok = await confirm('¿Eliminar este movimiento de la garantía? Esta acción no se puede deshacer.', {
      title: 'Eliminar movimiento', kind: 'warning',
    });
    if (!ok) return;
    setSaving(true);
    try {
      await apiFianzas.eliminar_movimiento(movId);
      setMovimientos(await apiFianzas.movimientos(fianzaId));
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo eliminar el movimiento', kind: 'error' });
    } finally { setSaving(false); }
  }

  async function handleCrearFianza() {
    if (!nuevaForm.importe_euros || Number(nuevaForm.importe_euros) <= 0) return;
    setSaving(true);
    try {
      await apiFianzas.crear({
        contrato_id: contratoId,
        tipo: nuevaForm.tipo,
        importe_pactado: Math.round(parseFloat(nuevaForm.importe_euros) * 100),
        mensualidades: nuevaForm.mensualidades ? parseFloat(nuevaForm.mensualidades) : null,
        notas: nuevaForm.notas || null,
      });
      setNuevaOpen(false);
      setNuevaForm({ tipo: 'fianza_legal', importe_euros: '', mensualidades: '', notas: '' });
      const updated = await apiFianzas.listar_contrato(contratoId);
      setFianzasList(updated);
      // auto-expandir la recién creada (última de la lista, id más alto)
      if (updated.length > 0) {
        const newest = updated[0];
        setExpandedId(newest.id);
        setMovimientos([]);
        setMovForm(f2 => ({ ...f2, importe_euros: (newest.importe_pactado / 100).toFixed(2) }));
      }
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo crear la fianza', kind: 'error' });
    } finally { setSaving(false); }
  }

  async function handleRegistrarMovimiento(fianzaId: number) {
    if (!movForm.importe_euros || Number(movForm.importe_euros) <= 0) return;
    setSaving(true);
    try {
      await apiFianzas.registrar_movimiento({
        fianza_id: fianzaId,
        tipo: movForm.tipo,
        fecha: movForm.fecha,
        importe: Math.round(parseFloat(movForm.importe_euros) * 100),
        motivo: movForm.motivo || null,
      });
      setMovForm({ tipo: 'recibida_inquilino', fecha: new Date().toISOString().slice(0, 10), importe_euros: '', motivo: '' });
      setMovimientos(await apiFianzas.movimientos(fianzaId));
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo registrar el movimiento', kind: 'error' });
    } finally { setSaving(false); }
  }

  return (
    <>
      <button
        onClick={openDialog}
        title="Fianza y garantías"
        className="flex flex-col items-center gap-1.5 rounded-md px-3 py-2.5 text-[12.5px] font-medium text-[#8b949e] transition-colors hover:opacity-80"
      >
        <Shield size={24} />
        <span>Fianza</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Fianza y garantías" description="Separada de la renta ordinaria y de las facturas periódicas" className="max-w-xl">
          {loading ? (
            <div className="py-8 text-center text-[15px] text-[#484f58]">Cargando…</div>
          ) : (
            <div className="flex flex-col gap-3">
              {fianzasList.map(f => (
                <div key={f.id} className="rounded-md border border-[#30363d]">
                  <div className="flex w-full items-center justify-between px-3 py-3">
                    <button onClick={() => toggleExpand(f)} className="flex-1 text-left">
                      <p className="text-[15px] font-medium text-[#e6edf3]">{TIPO_FIANZA_LABEL[f.tipo] ?? f.tipo}</p>
                      <p className="text-[14px] text-[#8b949e]">
                        Pactado {eur(f.importe_pactado)}
                        {f.organismo_nombre && ` · ${f.organismo_nombre}`}
                      </p>
                    </button>
                    <div className="flex items-center gap-2">
                      <Badge variant={ESTADO_FIANZA_VARIANT[f.estado] ?? 'muted'}>{ESTADO_FIANZA_LABEL[f.estado] ?? f.estado}</Badge>
                      <button onClick={() => abrirEditarFianza(f)} title="Editar fianza" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]">
                        <PencilLine size={14} />
                      </button>
                      <button onClick={() => handleEliminarFianza(f)} title="Eliminar fianza" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-red-400">
                        <Trash2 size={14} />
                      </button>
                      <button onClick={() => toggleExpand(f)} className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d]">
                        {expandedId === f.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                    </div>
                  </div>
                  {expandedId === f.id && (
                    <div className="border-t border-[#21262d] px-3 py-3 flex flex-col gap-3">
                      {editandoFianzaId === f.id ? (
                        <div className="rounded-md border border-[#30363d] p-3 flex flex-col gap-3">
                          <div className="grid grid-cols-2 gap-2">
                            <Select label="Tipo de garantía" value={editFianzaForm.tipo} onChange={e => setEditFianzaForm(f2 => ({ ...f2, tipo: e.target.value }))}>
                              <SelectOption value="fianza_legal">Fianza legal</SelectOption>
                              <SelectOption value="garantia_adicional">Garantía adicional</SelectOption>
                              <SelectOption value="aval_bancario">Aval bancario</SelectOption>
                              <SelectOption value="seguro_impago">Seguro de impago</SelectOption>
                              <SelectOption value="otro">Otro</SelectOption>
                            </Select>
                            <MoneyInput label="Importe pactado (€)" value={editFianzaForm.importe_euros}
                              onChange={v => setEditFianzaForm(f2 => ({ ...f2, importe_euros: v }))} />
                          </div>
                          <Input label="Mensualidades (opcional)" type="number" min="0" step="0.5" value={editFianzaForm.mensualidades}
                            onChange={e => setEditFianzaForm(f2 => ({ ...f2, mensualidades: e.target.value }))} placeholder="1" />
                          <Input label="Notas (opcional)" value={editFianzaForm.notas}
                            onChange={e => setEditFianzaForm(f2 => ({ ...f2, notas: e.target.value }))} />
                          <div className="flex items-center justify-end gap-2">
                            <Button size="sm" variant="secondary" onClick={() => setEditandoFianzaId(null)}>Cancelar</Button>
                            <Button size="sm" variant="primary" onClick={() => handleGuardarFianza(f.id)} disabled={saving}>
                              {saving ? 'Guardando…' : 'Guardar cambios'}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between text-[14px] text-[#8b949e]">
                          <span>Saldo con inquilino: <span className="text-[#e6edf3] font-medium">{eur(f.saldo_inquilino)}</span></span>
                          <span>Saldo en organismo: <span className="text-[#e6edf3] font-medium">{eur(f.saldo_organismo)}</span></span>
                        </div>
                      )}
                      {movimientos.length > 0 && (
                        <div className="rounded-md border border-[#30363d] divide-y divide-[#21262d]" style={{ padding: '8px 12px' }}>
                          {movimientos.map(m => editandoMovId === m.id ? (
                            <div key={m.id} className="flex flex-col gap-2 px-3 py-3">
                              <div className="grid grid-cols-2 gap-2">
                                <Select label="Movimiento" value={editMovForm.tipo} onChange={e => setEditMovForm(f2 => ({ ...f2, tipo: e.target.value }))}>
                                  <SelectOption value="recibida_inquilino">Recibida del inquilino</SelectOption>
                                  <SelectOption value="depositada_organismo">Depositada en organismo</SelectOption>
                                  <SelectOption value="recuperada_organismo">Recuperada del organismo</SelectOption>
                                  <SelectOption value="devuelta_inquilino">Devuelta al inquilino</SelectOption>
                                  <SelectOption value="retenida">Retenida</SelectOption>
                                </Select>
                                <Input label="Fecha" type="date" value={editMovForm.fecha} onChange={e => setEditMovForm(f2 => ({ ...f2, fecha: e.target.value }))} />
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <MoneyInput label="Importe (€)" value={editMovForm.importe_euros}
                                  onChange={v => setEditMovForm(f2 => ({ ...f2, importe_euros: v }))} />
                                <Input label="Motivo (opcional)" value={editMovForm.motivo} onChange={e => setEditMovForm(f2 => ({ ...f2, motivo: e.target.value }))} />
                              </div>
                              <div className="flex items-center justify-end gap-2">
                                <Button size="sm" variant="secondary" onClick={() => setEditandoMovId(null)}>Cancelar</Button>
                                <Button size="sm" variant="primary" onClick={() => handleGuardarMovimiento(f.id, m.id)} disabled={saving}>
                                  {saving ? 'Guardando…' : 'Guardar'}
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div key={m.id} className="flex items-center justify-between px-3 py-2 text-[14px]">
                              <span className="text-[#8b949e]">{TIPO_MOV_LABEL[m.tipo] ?? m.tipo} · {fDate(m.fecha)}</span>
                              <div className="flex items-center gap-2">
                                <span className="text-[#e6edf3] font-medium">{eur(m.importe)}</span>
                                <button onClick={() => abrirEditarMov(m)} title="Editar movimiento" className="flex h-6 w-6 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]">
                                  <PencilLine size={13} />
                                </button>
                                <button onClick={() => handleEliminarMovimiento(f.id, m.id)} title="Eliminar movimiento" className="flex h-6 w-6 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-red-400">
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        <Select label="Movimiento" value={movForm.tipo} onChange={e => setMovForm(f2 => ({ ...f2, tipo: e.target.value }))}>
                          <SelectOption value="recibida_inquilino">Recibida del inquilino</SelectOption>
                          <SelectOption value="depositada_organismo">Depositada en organismo</SelectOption>
                          <SelectOption value="recuperada_organismo">Recuperada del organismo</SelectOption>
                          <SelectOption value="devuelta_inquilino">Devuelta al inquilino</SelectOption>
                          <SelectOption value="retenida">Retenida</SelectOption>
                        </Select>
                        <Input label="Fecha" type="date" value={movForm.fecha} onChange={e => setMovForm(f2 => ({ ...f2, fecha: e.target.value }))} />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <MoneyInput label="Importe (€)" value={movForm.importe_euros}
                          onChange={v => setMovForm(f2 => ({ ...f2, importe_euros: v }))} />
                        <Input label="Motivo (opcional)" value={movForm.motivo} onChange={e => setMovForm(f2 => ({ ...f2, motivo: e.target.value }))} />
                      </div>
                      <Button size="sm" variant="primary" onClick={() => handleRegistrarMovimiento(f.id)} disabled={saving} className="self-end">
                        {saving ? 'Guardando…' : 'Registrar movimiento'}
                      </Button>
                    </div>
                  )}
                </div>
              ))}

              {nuevaOpen ? (
                <div className="rounded-md border border-[#30363d] p-3 flex flex-col gap-3">
                  <div className="grid grid-cols-2 gap-2">
                    <Select label="Tipo de garantía" value={nuevaForm.tipo} onChange={e => setNuevaForm(f => ({ ...f, tipo: e.target.value }))}>
                      <SelectOption value="fianza_legal">Fianza legal</SelectOption>
                      <SelectOption value="garantia_adicional">Garantía adicional</SelectOption>
                      <SelectOption value="aval_bancario">Aval bancario</SelectOption>
                      <SelectOption value="seguro_impago">Seguro de impago</SelectOption>
                      <SelectOption value="otro">Otro</SelectOption>
                    </Select>
                    <MoneyInput label="Importe pactado (€)" value={nuevaForm.importe_euros}
                      onChange={v => setNuevaForm(f => ({ ...f, importe_euros: v }))} />
                  </div>
                  <Input label="Mensualidades (opcional)" type="number" min="0" step="0.5" value={nuevaForm.mensualidades}
                    onChange={e => setNuevaForm(f => ({ ...f, mensualidades: e.target.value }))} placeholder="1" />
                  <div className="flex items-center justify-end gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setNuevaOpen(false)}>Cancelar</Button>
                    <Button size="sm" variant="primary" onClick={handleCrearFianza} disabled={saving}>
                      {saving ? 'Creando…' : 'Crear fianza'}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => setNuevaOpen(true)} className="self-start">
                  <Plus size={15} /> Añadir garantía
                </Button>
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

// ── Revisiones de renta ──────────────────────────────────────────

const ESTADO_REV_LABEL: Record<string, string> = {
  pendiente: 'Pendiente', confirmada: 'Confirmada', descartada: 'Descartada',
};
const ESTADO_REV_VARIANT: Record<string, 'ok'|'warn'|'default'|'muted'|'danger'> = {
  pendiente: 'warn', confirmada: 'ok', descartada: 'muted',
};

/** Entrada en vigor de la Ley 12/2023 (derecho a la vivienda): los contratos
 * firmados desde esta fecha se actualizan con el IRAV; los anteriores, con
 * el IPC general interanual. */
const UMBRAL_IRAV = '2023-05-26';

type MetodoRev = 'ipc' | 'irav';

interface MetodoRevState { pct: string; periodo: string; loading: boolean; error: string }

function MetodoRevisionCard({
  nombre, aplica, estado, importe, onFetch, onPctChange, onUsar,
}: {
  nombre:       string;
  aplica:       boolean;
  estado:       MetodoRevState;
  importe:      number | null;
  onFetch:      () => void;
  onPctChange:  (v: string) => void;
  onUsar:       () => void;
}) {
  return (
    <div
      className={aplica ? 'rounded-xl border-2 border-[#58a6ff] bg-[#58a6ff]/10 flex flex-col gap-2' : 'rounded-xl border-2 border-[#30363d] bg-[#161b22] flex flex-col gap-2'}
      style={{ padding: '14px' }}
    >
      <div className="flex items-center justify-between">
        <p className="text-[14px] font-semibold text-[#e6edf3]">{nombre}</p>
        {aplica && <Badge variant="ok">Aplica</Badge>}
      </div>
      <div className="flex items-center gap-2">
        <div className="w-20">
          <Input type="number" step="0.01" value={estado.pct} onChange={e => onPctChange(e.target.value)} placeholder="%" />
        </div>
        <span className="text-[14px] text-[#8b949e]">%</span>
        <button type="button" onClick={onFetch} disabled={estado.loading} className="text-[14px] text-[#58a6ff] hover:underline disabled:opacity-50">
          {estado.loading ? 'Consultando…' : 'Obtener del INE'}
        </button>
      </div>
      {estado.periodo && <p className="text-[13px] text-[#484f58]">Dato de {estado.periodo}</p>}
      {estado.error && <p className="text-[13px] text-[#f85149]">{estado.error}</p>}
      <p className="text-[14px] text-[#8b949e]">
        Importe resultante: <span className="text-[#e6edf3] font-medium">{importe != null ? eurMc(importe) : '—'}</span>
      </p>
      <Button size="sm" variant="secondary" type="button" onClick={onUsar} disabled={importe == null} className="self-start">
        Usar este valor
      </Button>
    </div>
  );
}

function RevisionRentaBtn({ contratoId, rentaActual, fechaReferencia, onDone }: { contratoId: number; rentaActual: number | null; fechaReferencia: string | null; onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [lista, setLista] = useState<RevisionRentaItem[]>([]);
  const [nuevaOpen, setNuevaOpen] = useState(false);
  const [nuevaForm, setNuevaForm] = useState({
    fecha_prevista: new Date().toISOString().slice(0, 10),
    indice_referencia: '',
    importe_propuesto_euros: '',
    motivo: '',
  });
  const [confirmandoId, setConfirmandoId] = useState<number | null>(null);
  const [confirmarForm, setConfirmarForm] = useState({ fecha_efecto: '', importe_euros: '' });
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({ fecha_prevista: '', indice_referencia: '', importe_propuesto_euros: '', motivo: '' });
  const [saving, setSaving] = useState(false);

  const metodoAplicable: MetodoRev = fechaReferencia && fechaReferencia >= UMBRAL_IRAV ? 'irav' : 'ipc';
  const [metodos, setMetodos] = useState<Record<MetodoRev, MetodoRevState>>({
    ipc:  { pct: '', periodo: '', loading: false, error: '' },
    irav: { pct: '', periodo: '', loading: false, error: '' },
  });

  function importeMetodo(tipo: MetodoRev): number | null {
    const pct = parseFloat(metodos[tipo].pct);
    if (rentaActual == null || Number.isNaN(pct)) return null;
    return Math.round(rentaActual * (1 + pct / 100));
  }

  async function fetchMetodo(tipo: MetodoRev) {
    setMetodos(m => ({ ...m, [tipo]: { ...m[tipo], loading: true, error: '' } }));
    try {
      const r = tipo === 'ipc' ? await apiRevisiones.obtener_ipc() : await apiRevisiones.obtener_irav();
      setMetodos(m => ({ ...m, [tipo]: { pct: String(r.valor), periodo: r.periodo, loading: false, error: '' } }));
    } catch (e: any) {
      setMetodos(m => ({ ...m, [tipo]: { ...m[tipo], loading: false, error: e?.mensaje ?? String(e) } }));
    }
  }

  function aplicarMetodo(tipo: MetodoRev) {
    const importe = importeMetodo(tipo);
    if (importe == null) return;
    const nombre = tipo === 'ipc' ? 'IPC general' : 'IRAV';
    const { pct, periodo } = metodos[tipo];
    setNuevaForm(f => ({
      ...f,
      importe_propuesto_euros: String(importe / 1000),
      indice_referencia: `${nombre} ${pct}%${periodo ? ` (${periodo})` : ''}`,
    }));
  }

  async function load() {
    setLoading(true);
    try { setLista(await apiRevisiones.listar(contratoId)); }
    catch (e) { console.error(e); }
    finally { setLoading(false); }
  }

  function openDialog() { setOpen(true); setConfirmandoId(null); load(); }

  async function handleCrear() {
    setSaving(true);
    try {
      await apiRevisiones.crear({
        contrato_id: contratoId,
        fecha_prevista: nuevaForm.fecha_prevista,
        indice_referencia: nuevaForm.indice_referencia || null,
        importe_propuesto: nuevaForm.importe_propuesto_euros ? Math.round(parseFloat(nuevaForm.importe_propuesto_euros) * 1000) : null,
        motivo: nuevaForm.motivo || null,
      });
      setNuevaOpen(false);
      setNuevaForm({ fecha_prevista: new Date().toISOString().slice(0, 10), indice_referencia: '', importe_propuesto_euros: '', motivo: '' });
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo crear la revisión', kind: 'error' });
    } finally { setSaving(false); }
  }

  function abrirConfirmar(r: RevisionRentaItem) {
    setConfirmandoId(r.id);
    setConfirmarForm({
      fecha_efecto: r.fecha_prevista,
      importe_euros: r.importe_propuesto != null ? String(r.importe_propuesto / 1000) : '',
    });
  }

  async function handleConfirmar(id: number) {
    if (!confirmarForm.importe_euros || Number(confirmarForm.importe_euros) <= 0) return;
    setSaving(true);
    try {
      await apiRevisiones.confirmar(id, Math.round(parseFloat(confirmarForm.importe_euros) * 1000), confirmarForm.fecha_efecto);
      setConfirmandoId(null);
      await load();
      onDone?.();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo confirmar la revisión', kind: 'error' });
    } finally { setSaving(false); }
  }

  async function handleDescartar(r: RevisionRentaItem) {
    const ok = await confirm(`¿Descartar la revisión prevista para ${r.fecha_prevista}?`, { title: 'Descartar revisión', kind: 'warning' });
    if (!ok) return;
    try { await apiRevisiones.descartar(r.id); await load(); onDone?.(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo descartar', kind: 'error' }); }
  }

  async function handleEliminar(r: RevisionRentaItem) {
    const aviso = r.estado === 'confirmada'
      ? `¿Eliminar esta revisión confirmada? Se eliminará también la condición de renta creada (${eurMc(r.importe_confirmado!)}/mes). Esta acción no se puede deshacer.`
      : `¿Eliminar esta revisión? Esta acción no se puede deshacer.`;
    const ok = await confirm(aviso, { title: 'Eliminar revisión', kind: 'warning' });
    if (!ok) return;
    try { await apiRevisiones.eliminar(r.id); await load(); onDone?.(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo eliminar', kind: 'error' }); }
  }

  function abrirEditar(r: RevisionRentaItem) {
    setEditandoId(r.id);
    setConfirmandoId(null);
    setEditForm({
      fecha_prevista: r.fecha_prevista,
      indice_referencia: r.indice_referencia ?? '',
      importe_propuesto_euros: r.importe_propuesto != null ? String(r.importe_propuesto / 1000) : '',
      motivo: r.motivo ?? '',
    });
  }

  async function handleGuardarEdicion(id: number) {
    setSaving(true);
    try {
      await apiRevisiones.actualizar(id, {
        fecha_prevista: editForm.fecha_prevista,
        indice_referencia: editForm.indice_referencia || null,
        importe_propuesto: editForm.importe_propuesto_euros ? Math.round(parseFloat(editForm.importe_propuesto_euros) * 1000) : null,
        motivo: editForm.motivo || null,
      });
      setEditandoId(null);
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar', kind: 'error' });
    } finally { setSaving(false); }
  }

  return (
    <>
      <button
        onClick={openDialog}
        title="Revisiones de renta"
        className="flex flex-col items-center gap-1.5 rounded-md px-3 py-2.5 text-[12.5px] font-medium text-[#8b949e] transition-colors hover:opacity-80"
      >
        <Percent size={24} />
        <span>Revisión renta</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Revisiones de renta" description={rentaActual != null ? `Renta vigente: ${eurMc(rentaActual)}/mes` : 'Historial de actualizaciones de renta'} className="max-w-xl">
          {loading ? (
            <div className="py-8 text-center text-[15px] text-[#484f58]">Cargando…</div>
          ) : (
            <div className="flex flex-col gap-3">
              {lista.length === 0 && !nuevaOpen && (
                <p className="text-[14px] text-[#484f58]">Sin revisiones registradas todavía.</p>
              )}
              {lista.map(r => (
                <div key={r.id} className="rounded-xl border-2 border-[#484f58] bg-[#161b22] shadow-md flex flex-col gap-3" style={{ padding: '16px' }}>
                  {editandoId === r.id ? (
                    <div className="flex flex-col gap-2">
                      <div className="grid grid-cols-2 gap-2">
                        <Input label="Fecha prevista" type="date" value={editForm.fecha_prevista}
                          onChange={e => setEditForm(f => ({ ...f, fecha_prevista: e.target.value }))} />
                        <Input label="Índice de referencia" value={editForm.indice_referencia}
                          onChange={e => setEditForm(f => ({ ...f, indice_referencia: e.target.value }))} placeholder="IPC agosto 2026" />
                      </div>
                      <MoneyInput label="Importe propuesto (€, opcional)" value={editForm.importe_propuesto_euros}
                        onChange={v => setEditForm(f => ({ ...f, importe_propuesto_euros: v }))} />
                      <Input label="Motivo (opcional)" value={editForm.motivo}
                        onChange={e => setEditForm(f => ({ ...f, motivo: e.target.value }))} />
                      <div className="flex items-center justify-end gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setEditandoId(null)}>Cancelar</Button>
                        <Button size="sm" variant="primary" onClick={() => handleGuardarEdicion(r.id)} disabled={saving}>
                          {saving ? 'Guardando…' : 'Guardar cambios'}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-[15px] font-medium text-[#e6edf3]">
                            {fDate(r.fecha_efecto ?? r.fecha_prevista)}
                            {r.indice_referencia && <span className="text-[#8b949e] font-normal"> · {r.indice_referencia}</span>}
                          </p>
                          <p className="text-[14px] text-[#8b949e]">
                            {r.importe_anterior != null ? eurMc(r.importe_anterior) : '—'}
                            {' → '}
                            {r.estado === 'confirmada' && r.importe_confirmado != null
                              ? eurMc(r.importe_confirmado)
                              : r.importe_propuesto != null ? `${eurMc(r.importe_propuesto)} (propuesto)` : '—'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge variant={ESTADO_REV_VARIANT[r.estado] ?? 'muted'}>{ESTADO_REV_LABEL[r.estado] ?? r.estado}</Badge>
                          {r.estado === 'pendiente' && (
                            <button onClick={() => abrirEditar(r)} title="Editar revisión" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]">
                              <PencilLine size={14} />
                            </button>
                          )}
                          <button onClick={() => handleEliminar(r)} title="Eliminar revisión" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      {r.estado === 'pendiente' && confirmandoId !== r.id && (
                        <div className="flex items-center gap-2">
                          <Button size="sm" variant="primary" onClick={() => abrirConfirmar(r)}>
                            <Check size={13} /> Confirmar
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => handleDescartar(r)}>
                            <X size={13} /> Descartar
                          </Button>
                        </div>
                      )}

                      {confirmandoId === r.id && (
                        <div className="flex flex-col gap-2 border-t border-[#21262d] pt-2">
                          <div className="grid grid-cols-2 gap-2">
                            <MoneyInput label="Importe confirmado (€)"
                              value={confirmarForm.importe_euros}
                              onChange={v => setConfirmarForm(f => ({ ...f, importe_euros: v }))} />
                            <Input label="Fecha de efecto" type="date"
                              value={confirmarForm.fecha_efecto}
                              onChange={e => setConfirmarForm(f => ({ ...f, fecha_efecto: e.target.value }))} />
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <Button size="sm" variant="secondary" onClick={() => setConfirmandoId(null)}>Cancelar</Button>
                            <Button size="sm" variant="primary" onClick={() => handleConfirmar(r.id)} disabled={saving}>
                              {saving ? 'Guardando…' : 'Confirmar revisión'}
                            </Button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ))}

              {nuevaOpen ? (
                <div className="rounded-xl border-2 border-[#484f58] bg-[#161b22] shadow-md flex flex-col gap-3" style={{ padding: '16px' }}>
                  <div>
                    <p className="text-[14px] font-semibold text-[#e6edf3]">Métodos de actualización</p>
                    <p className="text-[13px] text-[#8b949e]">
                      Según la fecha de referencia del contrato ({fechaReferencia ? fDate(fechaReferencia) : 'sin fecha'}), aplica el método
                      resaltado — IRAV para firmas desde el {UMBRAL_IRAV}, IPC general para las anteriores.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <MetodoRevisionCard
                      nombre="IPC general" aplica={metodoAplicable === 'ipc'} estado={metodos.ipc}
                      importe={importeMetodo('ipc')}
                      onFetch={() => fetchMetodo('ipc')}
                      onPctChange={v => setMetodos(m => ({ ...m, ipc: { ...m.ipc, pct: v } }))}
                      onUsar={() => aplicarMetodo('ipc')}
                    />
                    <MetodoRevisionCard
                      nombre="IRAV" aplica={metodoAplicable === 'irav'} estado={metodos.irav}
                      importe={importeMetodo('irav')}
                      onFetch={() => fetchMetodo('irav')}
                      onPctChange={v => setMetodos(m => ({ ...m, irav: { ...m.irav, pct: v } }))}
                      onUsar={() => aplicarMetodo('irav')}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input label="Fecha prevista" type="date" value={nuevaForm.fecha_prevista}
                      onChange={e => setNuevaForm(f => ({ ...f, fecha_prevista: e.target.value }))} />
                    <Input label="Índice de referencia" value={nuevaForm.indice_referencia}
                      onChange={e => setNuevaForm(f => ({ ...f, indice_referencia: e.target.value }))} placeholder="IPC agosto 2026" />
                  </div>
                  <MoneyInput label="Importe propuesto (€, opcional)" value={nuevaForm.importe_propuesto_euros}
                    onChange={v => setNuevaForm(f => ({ ...f, importe_propuesto_euros: v }))} />
                  <Input label="Motivo (opcional)" value={nuevaForm.motivo}
                    onChange={e => setNuevaForm(f => ({ ...f, motivo: e.target.value }))} />
                  <div className="flex items-center justify-end gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setNuevaOpen(false)}>Cancelar</Button>
                    <Button size="sm" variant="primary" onClick={handleCrear} disabled={saving}>
                      {saving ? 'Creando…' : 'Proponer revisión'}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => setNuevaOpen(true)} className="self-start">
                  <Plus size={15} /> Proponer revisión
                </Button>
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
      <FileText size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[16px] font-medium text-[#8b949e]">{hasItems ? 'Sin resultados' : 'Sin contratos todavía'}</p>
        <p className="text-[15px] text-[#484f58] mt-1">{hasItems ? 'Prueba a cambiar la búsqueda' : 'Crea el primer contrato de arrendamiento'}</p>
      </div>
      {!hasItems && <Button size="sm" variant="primary" onClick={onNew}><Plus size={15} /> Nuevo contrato</Button>}
    </div>
  );
}
