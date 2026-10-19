import { useEffect, useState, useCallback } from 'react';
import { Plus, ArrowUpCircle, Search } from 'lucide-react';
import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Badge }       from '@/components/ui/badge';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { gastos as api, proveedores as apiProv, type GastoRegistrarInput } from '@/api';
import type { Gasto, Proveedor } from '@/types';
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

// ── Página ────────────────────────────────────────────────────

export function GastosPage() {
  const { activoId } = useTitular();
  const [items, setItems]   = useState<Gasto[]>([]);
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

  useEffect(() => { load(); }, [load]);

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
        subtitle={loading ? '' : `${items.length} gasto${items.length !== 1 ? 's' : ''}${totalRegistrado > 0 ? ` · ${eur(totalRegistrado)} total` : ''}`}
        actions={<Button size="sm" variant="primary" onClick={openNew} disabled={activoId === null} title={activoId === null ? 'Selecciona un titular para registrar gastos' : undefined}><Plus size={13} /> Registrar gasto</Button>}
      />

      <div className="border-b border-[#30363d] px-6 py-2">
        <div className="relative w-64">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#484f58] pointer-events-none" />
          <input type="text" placeholder="Buscar por descripción, número…" value={search} onChange={e => setSearch(e.target.value)}
            className="h-8 w-full rounded-md border border-[#30363d] bg-[#0d1117] pl-7 pr-3 text-[13px] text-[#e6edf3] placeholder:text-[#484f58] outline-none focus:border-[#58a6ff]" />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-[#484f58] text-[14px]">Cargando…</div>
        ) : filtered.length === 0 ? (
          <EmptyState hasItems={items.length > 0} onNew={openNew} />
        ) : (
          <table className="w-full text-[14px]">
            <thead>
              <tr className="border-b border-[#30363d] text-left">
                {['Código','Tipo','Fecha','Descripción','Base','IVA','Total','Estado'].map(h => (
                  <th key={h} className="px-6 py-2 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map(g => (
                <tr key={g.id} className="border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                  <td className="px-6 py-3"><span className="font-mono text-[13px] text-[#8b949e]">{g.codigo}</span></td>
                  <td className="px-6 py-3"><Badge variant="muted">{TIPO_LABEL[g.tipo_documento] ?? g.tipo_documento}</Badge></td>
                  <td className="px-6 py-3 text-[#8b949e]">{g.fecha_documento ?? '—'}</td>
                  <td className="px-6 py-3 max-w-[200px]">
                    {g.numero_documento && <p className="font-mono text-[12px] text-[#484f58]">{g.numero_documento}</p>}
                    <p className="text-[#e6edf3] truncate">{g.descripcion ?? '—'}</p>
                  </td>
                  <td className="px-6 py-3 tabular-nums text-[#8b949e]">{eur(g.base)}</td>
                  <td className="px-6 py-3 tabular-nums text-[#8b949e]">{eur(g.cuota_iva)}</td>
                  <td className="px-6 py-3 tabular-nums font-medium text-[#e6edf3]">{eur(g.total)}</td>
                  <td className="px-6 py-3">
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
              <Input label="Base imponible (€)" required type="number" min="0" step="0.01"
                value={form.base_euros}
                onChange={e => setForm(f => ({ ...f, base_euros: e.target.value }))}
                error={errors.base_euros} placeholder="0,00" />
              <Input label="IVA (%)" type="number" min="0" max="21" step="1"
                value={form.iva_pct}
                onChange={e => setForm(f => ({ ...f, iva_pct: e.target.value }))} />
              <Input label="Retención (%)" type="number" min="0" max="100" step="1"
                value={form.retencion_pct}
                onChange={e => setForm(f => ({ ...f, retencion_pct: e.target.value }))} />
            </div>

            {basePreview > 0 && (
              <div className="flex items-center justify-between rounded-md bg-[#161b22] border border-[#30363d] px-3 py-2 text-[13px]">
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
  );
}

function EmptyState({ hasItems, onNew }: { hasItems: boolean; onNew: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <ArrowUpCircle size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[15px] font-medium text-[#8b949e]">{hasItems ? 'Sin resultados' : 'Sin gastos todavía'}</p>
        <p className="text-[13px] text-[#484f58] mt-1">{hasItems ? 'Prueba a cambiar la búsqueda' : 'Registra las facturas y recibos de tus proveedores'}</p>
      </div>
      {!hasItems && <Button size="sm" variant="primary" onClick={onNew}><Plus size={13} /> Registrar gasto</Button>}
    </div>
  );
}
