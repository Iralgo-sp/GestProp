import { useEffect, useState, useCallback } from 'react';
import { FileText, Search } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge }      from '@/components/ui/badge';
import { facturas as api } from '@/api';
import { eur } from '@/lib/utils';
import { useTitular } from '@/context/TitularContext';

// ── Tipo local (FacturaListItem del backend) ──────────────────

interface FacturaItem {
  id:                  number;
  codigo:              string;
  numero_completo:     string | null;
  contrato_id:         number | null;
  fecha_emision:       string | null;
  fecha_vencimiento:   string | null;
  periodo_desde:       string | null;
  periodo_hasta:       string | null;
  estado:              string;
  total:               number; // céntimos
  pendiente:           number; // céntimos
  // joins del backend
  arrendatario_nombre?: string | null;
  inmueble_nombre?:     string | null;
  inmueble_codigo?:     string | null;
}

// ── Estado badge ─────────────────────────────────────────────

const ESTADO_VARIANT: Record<string, 'ok'|'warn'|'default'|'muted'|'danger'> = {
  borrador:      'muted',
  emitida:       'warn',
  cobro_parcial: 'warn',
  cobrada:       'ok',
  rectificada:   'muted',
  anulada:       'danger',
};
const ESTADO_LABEL: Record<string, string> = {
  borrador:      'Borrador',
  emitida:       'Emitida',
  cobro_parcial: 'Parcialmente cobrada',
  cobrada:       'Cobrada',
  rectificada:   'Rectificada',
  anulada:       'Anulada',
};

// ── Página ────────────────────────────────────────────────────

export function FacturacionPage() {
  const { activoId } = useTitular();
  const [items, setItems]   = useState<FacturaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listar(activoId);
      setItems(data as unknown as FacturaItem[]);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [activoId, filtroEstado]);

  useEffect(() => { load(); }, [load]);

  const filtered = items.filter(i => {
    const q = search.toLowerCase();
    return !q ||
      (i.codigo ?? '').toLowerCase().includes(q) ||
      (i.numero_completo ?? '').toLowerCase().includes(q) ||
      (i.arrendatario_nombre ?? '').toLowerCase().includes(q) ||
      (i.inmueble_codigo ?? '').toLowerCase().includes(q);
  });

  const ESTADOS = [
    { key: '',             label: 'Todas' },
    { key: 'emitida',      label: 'Emitidas' },
    { key: 'cobro_parcial',label: 'Parciales' },
    { key: 'cobrada',      label: 'Cobradas' },
    { key: 'borrador',     label: 'Borradores' },
  ];

  return (
    <>
      <PageHeader
        title="Facturación"
        subtitle={loading ? '' : `${filtered.length} factura${filtered.length !== 1 ? 's' : ''}`}
      />

      <div className="border-b border-[#30363d] px-6 py-2 flex items-center gap-3">
        <div className="relative w-64">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#484f58] pointer-events-none" />
          <input type="text" placeholder="Buscar factura, arrendatario…" value={search} onChange={e => setSearch(e.target.value)}
            className="h-8 w-full rounded-md border border-[#30363d] bg-[#0d1117] pl-7 pr-3 text-[13px] text-[#e6edf3] placeholder:text-[#484f58] outline-none focus:border-[#58a6ff]" />
        </div>
        <div className="flex gap-1">
          {ESTADOS.map(e => (
            <button key={e.key} onClick={() => setFiltroEstado(e.key)}
              className={`h-7 rounded px-2.5 text-[12px] font-medium transition-colors
                ${filtroEstado === e.key
                  ? 'bg-[#1f6feb] text-white'
                  : 'text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]'
                }`}
            >
              {e.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-[#484f58] text-[14px]">Cargando…</div>
        ) : filtered.length === 0 ? (
          <EmptyState />
        ) : (
          <table className="w-full text-[14px]">
            <thead>
              <tr className="border-b border-[#30363d] text-left">
                {['Número','Fecha emisión','Período','Inmueble / Arrendatario','Importe','Pendiente','Estado'].map(h => (
                  <th key={h} className="px-6 py-2 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map(f => {
                const vencida = f.pendiente > 0 && f.fecha_vencimiento && f.fecha_vencimiento < new Date().toISOString().slice(0,10);
                return (
                  <tr key={f.id} className="group border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                    <td className="px-6 py-3">
                      <span className="font-mono text-[13px] text-[#e6edf3] font-medium">
                        {f.numero_completo ?? f.codigo}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-[#8b949e]">{f.fecha_emision ?? '—'}</td>
                    <td className="px-6 py-3 text-[13px] text-[#8b949e]">
                      {f.periodo_desde && f.periodo_hasta
                        ? `${f.periodo_desde} – ${f.periodo_hasta}`
                        : '—'}
                    </td>
                    <td className="px-6 py-3">
                      {f.inmueble_codigo && <p className="text-[12px] text-[#484f58]">{f.inmueble_codigo}</p>}
                      <p className="text-[#e6edf3]">{f.arrendatario_nombre ?? '—'}</p>
                    </td>
                    <td className="px-6 py-3 tabular-nums text-right font-medium text-[#e6edf3]">
                      {eur(f.total)}
                    </td>
                    <td className={`px-6 py-3 tabular-nums text-right font-medium ${
                      f.pendiente <= 0 ? 'text-[#3fb950]' : vencida ? 'text-[#f85149]' : 'text-[#d29922]'
                    }`}>
                      {f.pendiente <= 0 ? '—' : eur(f.pendiente)}
                    </td>
                    <td className="px-6 py-3">
                      <Badge variant={ESTADO_VARIANT[f.estado] ?? 'muted'}>
                        {ESTADO_LABEL[f.estado] ?? f.estado}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <FileText size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[15px] font-medium text-[#8b949e]">Sin facturas todavía</p>
        <p className="text-[13px] text-[#484f58] mt-1">Las facturas se generan desde los contratos activos</p>
      </div>
    </div>
  );
}
