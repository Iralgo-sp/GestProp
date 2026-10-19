import { useEffect, useState, useCallback } from 'react';
import { Plus, ArrowDownCircle, Search } from 'lucide-react';
import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Badge }       from '@/components/ui/badge';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { cobros as api, arrendatarios as apiArr, type CobroRegistrarInput } from '@/api';
import type { Cobro, Arrendatario } from '@/types';
import { useTitular } from '@/context/TitularContext';
import { eur } from '@/lib/utils';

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
  const [items, setItems]   = useState<Cobro[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving]         = useState(false);
  const [arrList, setArrList]       = useState<Arrendatario[]>([]);

  const [form, setForm] = useState({
    fecha:           new Date().toISOString().slice(0, 10),
    importe_euros:   '',
    medio:           'transferencia',
    referencia:      '',
    arrendatario_id: '',
    notas:           '',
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
    apiArr.listar().then(arr => setArrList(arr.filter(a => a.estado === 'activo')));
    setForm({
      fecha: new Date().toISOString().slice(0, 10),
      importe_euros: '', medio: 'transferencia', referencia: '', arrendatario_id: '', notas: '',
    });
    setErrors({});
    setDialogOpen(true);
  }

  async function handleSave() {
    const e: Record<string, string> = {};
    if (!form.fecha)                                  e.fecha         = 'La fecha es obligatoria';
    if (!form.importe_euros || Number(form.importe_euros) <= 0) e.importe_euros = 'El importe debe ser mayor que 0';
    if (Object.keys(e).length > 0) { setErrors(e); return; }
    setSaving(true);
    try {
      const input: CobroRegistrarInput = {
        fecha:            form.fecha,
        importe:          Math.round(parseFloat(form.importe_euros) * 100),
        medio:            form.medio,
        titular_id:       activoId!,
        referencia:       form.referencia || null,
        arrendatario_id:  form.arrendatario_id ? Number(form.arrendatario_id) : null,
        notas:            form.notas || null,
      };
      await api.registrar(input);
      setDialogOpen(false);
      await load();
    } catch (err) { console.error(err); }
    finally { setSaving(false); }
  }

  const filtered = items.filter(i => {
    const q = search.toLowerCase();
    return !q || i.codigo.toLowerCase().includes(q) || (i.referencia ?? '').toLowerCase().includes(q);
  });

  const totalSinAsignar = filtered
    .filter(i => i.estado === 'sin_asignar' || i.estado === 'parcial')
    .reduce((s, i) => s + (i.pendiente ?? i.importe), 0);

  return (
    <>
      <PageHeader
        title="Cobros"
        subtitle={loading ? '' : `${items.length} cobro${items.length !== 1 ? 's' : ''}${totalSinAsignar > 0 ? ` · ${eur(totalSinAsignar)} sin asignar` : ''}`}
        actions={<Button size="sm" variant="primary" onClick={openNew} disabled={activoId === null} title={activoId === null ? 'Selecciona un titular para registrar cobros' : undefined}><Plus size={13} /> Registrar cobro</Button>}
      />

      <div className="border-b border-[#30363d] px-6 py-2">
        <div className="relative w-64">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#484f58] pointer-events-none" />
          <input type="text" placeholder="Buscar por código o referencia…" value={search} onChange={e => setSearch(e.target.value)}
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
                {['Código','Fecha','Importe','Medio','Referencia','Pendiente','Estado'].map(h => (
                  <th key={h} className="px-6 py-2 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map(c => (
                <tr key={c.id} className="border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                  <td className="px-6 py-3"><span className="font-mono text-[13px] text-[#8b949e]">{c.codigo}</span></td>
                  <td className="px-6 py-3 text-[#8b949e]">{c.fecha}</td>
                  <td className="px-6 py-3 tabular-nums font-medium text-[#e6edf3]">{eur(c.importe)}</td>
                  <td className="px-6 py-3"><Badge variant="muted">{MEDIO_LABEL[c.medio] ?? c.medio}</Badge></td>
                  <td className="px-6 py-3 font-mono text-[13px] text-[#8b949e]">{c.referencia ?? '—'}</td>
                  <td className="px-6 py-3 tabular-nums">
                    {c.pendiente != null && c.pendiente > 0
                      ? <span className="text-[#d29922] font-medium">{eur(c.pendiente)}</span>
                      : <span className="text-[#3fb950]">—</span>
                    }
                  </td>
                  <td className="px-6 py-3">
                    <Badge variant={ESTADO_VARIANT[c.estado] ?? 'muted'}>
                      {ESTADO_LABEL[c.estado] ?? c.estado}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent title="Registrar cobro" description="Ingreso recibido de un arrendatario o contrato">
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4">
              <Input label="Fecha" required type="date" value={form.fecha}
                onChange={e => setForm(f => ({ ...f, fecha: e.target.value }))}
                error={errors.fecha} />
              <Input label="Importe (€)" required type="number" min="0" step="0.01"
                value={form.importe_euros}
                onChange={e => setForm(f => ({ ...f, importe_euros: e.target.value }))}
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
            <Select label="Arrendatario (opcional)" value={form.arrendatario_id}
              onChange={e => setForm(f => ({ ...f, arrendatario_id: e.target.value }))}>
              <option value="">— Sin arrendatario —</option>
              {arrList.map(a => (
                <SelectOption key={a.id} value={String(a.id)}>{a.nombre}</SelectOption>
              ))}
            </Select>
            <Textarea label="Notas" value={form.notas} onChange={e => setForm(f => ({ ...f, notas: e.target.value }))} rows={2} />
          </div>
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">Cancelar</Button></DialogClose>
            <Button size="sm" variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Guardando…' : 'Registrar cobro'}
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
      <ArrowDownCircle size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[15px] font-medium text-[#8b949e]">{hasItems ? 'Sin resultados' : 'Sin cobros todavía'}</p>
        <p className="text-[13px] text-[#484f58] mt-1">{hasItems ? 'Prueba a cambiar la búsqueda' : 'Registra los pagos recibidos de los arrendatarios'}</p>
      </div>
      {!hasItems && <Button size="sm" variant="primary" onClick={onNew}><Plus size={13} /> Registrar cobro</Button>}
    </div>
  );
}
