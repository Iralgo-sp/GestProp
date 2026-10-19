import { useEffect, useState, useCallback } from 'react';
import {
  Plus, FileText, Calendar, ArrowRight,
  PlayCircle, XCircle, Search,
} from 'lucide-react';
import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Badge }       from '@/components/ui/badge';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { contratos as api, inmuebles as apiInm, arrendatarios as apiArr, type ContratoBasicoInput } from '@/api';
import type { Inmueble, Arrendatario } from '@/types';
import { useTitular } from '@/context/TitularContext';
import { eur } from '@/lib/utils';

// ── Tipos locales (del backend económico simplificado) ────────

interface ContratoItem {
  id: number;
  codigo: string;
  tipo: string;
  estado: string;
  fecha_inicio: string;
  fecha_fin_prevista: string | null;
  fecha_fin_real: string | null;
  inmueble_codigo: string | null;
  inmueble_nombre: string | null;
  inmueble_direccion: string | null;
  arrendatario_nombre: string | null;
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
const ESTADO_VARIANT: Record<string, 'ok'|'warn'|'default'|'muted'|'danger'> = {
  borrador:         'muted',
  pendiente_inicio: 'warn',
  activo:           'ok',
  finalizado:       'muted',
  resuelto:         'danger',
  cancelado:        'muted',
};

const TIPO_LABEL: Record<string, string> = {
  vivienda_habitual: 'Vivienda habitual',
  temporada:         'Temporada',
  uso_distinto:      'Uso distinto',
  garaje:            'Garaje',
  otro:              'Otro',
};

// ── Página ────────────────────────────────────────────────────

export function ContratosPage() {
  const { activoId } = useTitular();
  const [items, setItems]   = useState<ContratoItem[]>([]);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving]         = useState(false);
  const [inmueblesList, setInmueblesList] = useState<Inmueble[]>([]);
  const [arrList, setArrList]            = useState<Arrendatario[]>([]);

  const [form, setForm] = useState({
    tipo:               'vivienda_habitual',
    fecha_inicio:       '',
    fecha_fin_prevista: '',
    inmueble_id:        '',
    arrendatario_id:    '',
    renta_euros:        '',
    dia_vencimiento:    '5',
    plazo_pago_dias:    '7',
    forma_pago:         'transferencia',
    iva_pct:            '0',
    notas:              '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await api.listar(activoId) as unknown as ContratoItem[]); }
    catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [activoId]);

  useEffect(() => { load(); }, [load]);

  function openNew() {
    Promise.all([apiInm.listar(activoId), apiArr.listar()]).then(([inm, arr]) => {
      setInmueblesList(inm.filter(i => i.estado_ocupacion === 'disponible' || i.estado_ocupacion === 'reservado'));
      setArrList(arr.filter(a => a.estado === 'activo'));
    });
    setForm({
      tipo: 'vivienda_habitual', fecha_inicio: '', fecha_fin_prevista: '',
      inmueble_id: '', arrendatario_id: '', renta_euros: '',
      dia_vencimiento: '5', plazo_pago_dias: '7', forma_pago: 'transferencia',
      iva_pct: '0', notas: '',
    });
    setErrors({});
    setDialogOpen(true);
  }

  async function handleSave() {
    const e: Record<string, string> = {};
    if (!form.inmueble_id)    e.inmueble_id    = 'Selecciona un inmueble';
    if (!form.arrendatario_id) e.arrendatario_id = 'Selecciona un arrendatario';
    if (!form.fecha_inicio)   e.fecha_inicio   = 'La fecha de inicio es obligatoria';
    if (!form.renta_euros || Number(form.renta_euros) <= 0) e.renta_euros = 'La renta debe ser mayor que 0';
    if (Object.keys(e).length > 0) { setErrors(e); return; }
    setSaving(true);
    try {
      const input: ContratoBasicoInput = {
        tipo:               form.tipo,
        fecha_inicio:       form.fecha_inicio,
        fecha_fin_prevista: form.fecha_fin_prevista || null,
        inmueble_id:        Number(form.inmueble_id),
        arrendatario_id:    Number(form.arrendatario_id),
        renta_importe:      Math.round(parseFloat(form.renta_euros) * 100),
        dia_vencimiento:    Number(form.dia_vencimiento),
        plazo_pago_dias:    Number(form.plazo_pago_dias),
        forma_pago:         form.forma_pago,
        iva_defecto:        Math.round(parseFloat(form.iva_pct) * 100),
        notas:              form.notas || null,
      };
      await api.crear_basico(input);
      setDialogOpen(false);
      await load();
    } catch (err) { console.error(err); }
    finally { setSaving(false); }
  }

  async function handleActivar(id: number) {
    try { await api.activar(id); await load(); }
    catch (e) { console.error(e); }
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

  return (
    <>
      <PageHeader
        title="Contratos"
        subtitle={loading ? '' : `${activos.length} activo${activos.length !== 1 ? 's' : ''}`}
        actions={<Button size="sm" variant="primary" onClick={openNew}><Plus size={13} /> Nuevo contrato</Button>}
      />

      <div className="border-b border-[#30363d] px-6 py-2">
        <div className="relative w-64">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#484f58] pointer-events-none" />
          <input type="text" placeholder="Buscar contrato, arrendatario…" value={search} onChange={e => setSearch(e.target.value)}
            className="h-8 w-full rounded-md border border-[#30363d] bg-[#0d1117] pl-7 pr-3 text-[13px] text-[#e6edf3] placeholder:text-[#484f58] outline-none focus:border-[#58a6ff]" />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-[#484f58] text-[14px]">Cargando…</div>
        ) : filtered.length === 0 ? (
          <EmptyState hasItems={items.length > 0} onNew={openNew} />
        ) : (
          <>
            <ContratoTable items={activos}    title="Activos"     onActivar={handleActivar} onLoad={load} />
            <ContratoTable items={pendientes} title="Pendientes"  onActivar={handleActivar} onLoad={load} />
            <ContratoTable items={cerrados}   title="Finalizados" onActivar={handleActivar} onLoad={load} />
          </>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent title="Nuevo contrato" description="Arrendamiento básico — un inmueble, un arrendatario" className="max-w-xl">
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
              onChange={e => setForm(f => ({ ...f, inmueble_id: e.target.value }))}
              error={errors.inmueble_id}
            >
              <option value="">— Selecciona inmueble —</option>
              {inmueblesList.map(i => (
                <SelectOption key={i.id} value={String(i.id)}>
                  {i.codigo} — {i.nombre ?? i.direccion}
                </SelectOption>
              ))}
            </Select>

            <Select label="Arrendatario" required value={form.arrendatario_id}
              onChange={e => setForm(f => ({ ...f, arrendatario_id: e.target.value }))}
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

            <div className="grid grid-cols-3 gap-4">
              <Input label="Renta mensual (€)" required type="number" min="0" step="0.01"
                value={form.renta_euros}
                onChange={e => setForm(f => ({ ...f, renta_euros: e.target.value }))}
                error={errors.renta_euros} placeholder="800,00" />
              <Input label="IVA (%)" type="number" min="0" max="21" step="0.1"
                value={form.iva_pct}
                onChange={e => setForm(f => ({ ...f, iva_pct: e.target.value }))}
                hint="0 para vivienda habitual" />
              <Input label="Día de vencimiento" type="number" min="1" max="28"
                value={form.dia_vencimiento}
                onChange={e => setForm(f => ({ ...f, dia_vencimiento: e.target.value }))} />
            </div>

            <Textarea label="Notas" value={form.notas} onChange={e => setForm(f => ({ ...f, notas: e.target.value }))} rows={2} />
          </div>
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

function ContratoTable({
  items, title, onActivar, onLoad,
}: {
  items:     ContratoItem[];
  title:     string;
  onActivar: (id: number) => void;
  onLoad:    () => void;
}) {
  if (items.length === 0) return null;
  return (
    <section>
      <h3 className="px-6 py-2 text-[11px] font-semibold uppercase tracking-widest text-[#484f58] border-b border-[#21262d]">
        {title} ({items.length})
      </h3>
      <table className="w-full text-[14px]">
        <thead>
          <tr className="text-left">
            {['Código','Tipo','Inmueble','Arrendatario','Período','Renta','Estado',''].map(h => (
              <th key={h} className="px-6 py-2 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map(c => (
            <tr key={c.id} className="group border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
              <td className="px-6 py-3"><span className="font-mono text-[13px] text-[#8b949e]">{c.codigo}</span></td>
              <td className="px-6 py-3"><Badge variant="muted">{TIPO_LABEL[c.tipo] ?? c.tipo}</Badge></td>
              <td className="px-6 py-3 max-w-[160px]">
                {c.inmueble_codigo && <p className="text-[12px] text-[#484f58]">{c.inmueble_codigo}</p>}
                <p className="text-[#e6edf3] truncate">{c.inmueble_nombre ?? c.inmueble_direccion ?? '—'}</p>
              </td>
              <td className="px-6 py-3 text-[#e6edf3]">{c.arrendatario_nombre ?? '—'}</td>
              <td className="px-6 py-3">
                <div className="flex items-center gap-1 text-[13px] text-[#8b949e]">
                  <Calendar size={11} className="opacity-50" />
                  {c.fecha_inicio}
                  {(c.fecha_fin_prevista || c.fecha_fin_real) && (
                    <><ArrowRight size={10} />{c.fecha_fin_real ?? c.fecha_fin_prevista}</>
                  )}
                </div>
              </td>
              <td className="px-6 py-3 text-[#e6edf3] font-medium tabular-nums">
                {c.renta_importe != null ? eur(c.renta_importe) + '/mes' : '—'}
              </td>
              <td className="px-6 py-3">
                <Badge variant={ESTADO_VARIANT[c.estado] ?? 'muted'}>{ESTADO_LABEL[c.estado] ?? c.estado}</Badge>
              </td>
              <td className="px-6 py-3">
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  {c.estado === 'pendiente_inicio' && (
                    <button onClick={() => onActivar(c.id)} title="Activar" className="flex h-7 w-7 items-center justify-center rounded text-[#3fb950] hover:bg-[#3fb950]/10">
                      <PlayCircle size={14} />
                    </button>
                  )}
                  {c.estado === 'activo' && (
                    <FinalizarBtn id={c.id} onDone={onLoad} />
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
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
      <button onClick={() => setOpen(true)} title="Finalizar" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
        <XCircle size={14} />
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

function EmptyState({ hasItems, onNew }: { hasItems: boolean; onNew: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <FileText size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[15px] font-medium text-[#8b949e]">{hasItems ? 'Sin resultados' : 'Sin contratos todavía'}</p>
        <p className="text-[13px] text-[#484f58] mt-1">{hasItems ? 'Prueba a cambiar la búsqueda' : 'Crea el primer contrato de arrendamiento'}</p>
      </div>
      {!hasItems && <Button size="sm" variant="primary" onClick={onNew}><Plus size={13} /> Nuevo contrato</Button>}
    </div>
  );
}
