import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2, Receipt, ArrowDownToLine, ArrowUpFromLine,
  RotateCcw, CalendarClock, Clock, ClipboardList,
  Plus, TrendingDown, TrendingUp, ChevronLeft, ChevronRight,
} from 'lucide-react';

import { PageHeader }  from '@/components/layout/PageHeader';
import { KpiCard }     from '@/components/dashboard/KpiCard';
import { AlertRow }    from '@/components/dashboard/AlertRow';
import { Button }      from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import {
  dashboard, type ResumenDashboard, type ResumenPeriodo,
  inmuebles as apiInm, facturas as apiFac, gastos as apiGas,
  informes, type FacturaListItem, type GastoListItem, type InformeIrpfInmueble,
} from '@/api';
import type { Inmueble } from '@/types';
import { eur }         from '@/lib/utils';
import { useTitular }  from '@/context/TitularContext';

const HOY = new Date().toISOString().slice(0, 10);

interface DrillRow {
  id:         number;
  primary:    string;
  secondary?: string | null;
  amount?:    string;
}

interface DrillState {
  titulo:  string;
  pagina:  string;
  etiqueta: string;
  rows:    DrillRow[];
}

const EMPTY: ResumenDashboard = {
  inmuebles_ocupados: 0, inmuebles_disponibles: 0, inmuebles_no_disponibles: 0,
  facturas_vencidas: 0,  facturas_vencidas_importe: 0,
  facturas_pendientes: 0, facturas_pendientes_importe: 0,
  gastos_vencidos: 0,    gastos_vencidos_importe: 0,
  gastos_pendientes: 0,  gastos_pendientes_importe: 0,
  revisiones_proximas: 0, contratos_por_vencer: 0, previsiones_pendientes: 0,
};

const EMPTY_PERIODO: ResumenPeriodo = {
  ingresos_mes: 0, ingresos_anno: 0, num_cobros_mes: 0, num_cobros_anno: 0,
  gastos_mes: 0, gastos_anno: 0, num_pagos_mes: 0, num_pagos_anno: 0,
  anno_mes: '', anno: '',
};


export function DashboardPage() {
  const [data, setData]       = useState<ResumenDashboard>(EMPTY);
  const [periodo, setPeriodo] = useState<ResumenPeriodo>(EMPTY_PERIODO);
  const [loading, setLoading] = useState(true);
  const [anioGrafico, setAnioGrafico] = useState(() => new Date().getFullYear());
  const navigate = useNavigate();
  const { activoId } = useTitular();

  const [drill, setDrill] = useState<DrillState | null>(null);
  const [drillLoading, setDrillLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      dashboard.resumen(activoId),
      dashboard.periodo(activoId),
    ])
      .then(([res, per]) => { setData(res); setPeriodo(per); })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [activoId]);

  const totalInmuebles = data.inmuebles_ocupados + data.inmuebles_disponibles + data.inmuebles_no_disponibles;
  const totalAlertas   = data.facturas_vencidas + data.gastos_vencidos +
                         data.revisiones_proximas + data.contratos_por_vencer +
                         data.previsiones_pendientes;

  async function abrirInmuebles(titulo: string, filtro: (i: Inmueble) => boolean) {
    setDrill({ titulo, pagina: '/inmuebles', etiqueta: 'Inmuebles', rows: [] });
    setDrillLoading(true);
    try {
      const items = await apiInm.listar(activoId);
      const rows: DrillRow[] = items.filter(filtro).map(i => ({
        id: i.id,
        primary: i.nombre || i.direccion || i.codigo,
        secondary: i.codigo,
      }));
      setDrill({ titulo, pagina: '/inmuebles', etiqueta: 'Inmuebles', rows });
    } catch (e) { console.error(e); }
    finally { setDrillLoading(false); }
  }

  async function abrirFacturas(titulo: string, filtro: (f: FacturaListItem) => boolean) {
    setDrill({ titulo, pagina: '/facturacion', etiqueta: 'Facturación', rows: [] });
    setDrillLoading(true);
    try {
      const items = await apiFac.listar(activoId);
      const rows: DrillRow[] = items.filter(filtro).map(f => ({
        id: f.id,
        primary: f.numero_completo ?? f.codigo,
        secondary: f.arrendatario_nombre ?? f.inmueble_direccion,
        amount: eur(f.pendiente),
      }));
      setDrill({ titulo, pagina: '/facturacion', etiqueta: 'Facturación', rows });
    } catch (e) { console.error(e); }
    finally { setDrillLoading(false); }
  }

  async function abrirGastos(titulo: string, filtro: (g: GastoListItem) => boolean) {
    setDrill({ titulo, pagina: '/gastos', etiqueta: 'Gastos', rows: [] });
    setDrillLoading(true);
    try {
      const items = await apiGas.listar(activoId);
      const rows: DrillRow[] = items.filter(filtro).map(g => ({
        id: g.id,
        primary: g.descripcion || g.numero_documento || g.codigo,
        secondary: g.proveedor_nombre,
        amount: eur(g.pendiente),
      }));
      setDrill({ titulo, pagina: '/gastos', etiqueta: 'Gastos', rows });
    } catch (e) { console.error(e); }
    finally { setDrillLoading(false); }
  }

  return (
    <>
      <PageHeader
        title="Cuadro de mando"
        subtitle={loading ? '' : `${totalInmuebles} inmuebles · ${totalAlertas} alertas`}
        popoutRuta="/dashboard"
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => navigate('/cobros')}>
              <ArrowDownToLine size={15} /> Cobro
            </Button>
            <Button size="sm" variant="secondary" onClick={() => navigate('/gastos')}>
              <ArrowUpFromLine size={15} /> Gasto
            </Button>
          </div>
        }
      />

      {/* pr es 5px menos que pl porque el Shell ya añade 5px de margen hasta el borde
          de la ventana: así la distancia hasta la línea del menú (izquierda) y hasta
          el borde de la pantalla (derecha) quedan exactamente iguales. */}
      <div className="flex-1 overflow-y-auto py-6 space-y-8" style={{ paddingLeft: '32px', paddingRight: '27px' }}>

        {/* ── KPIs de ocupación ─────────────────────────────── */}
        <section>
          <SectionTitle>Cartera</SectionTitle>
          <div className="grid grid-cols-3 gap-4 mt-3">
            <KpiCard
              label="Alquilados"
              value={data.inmuebles_ocupados}
              icon={Building2}
              variant="ok"
              onClick={() => abrirInmuebles('Inmuebles alquilados', i => i.estado_ocupacion === 'alquilado')}
            />
            <KpiCard
              label="Disponibles"
              value={data.inmuebles_disponibles}
              icon={Building2}
              variant={data.inmuebles_disponibles > 0 ? 'warn' : 'ok'}
              onClick={() => abrirInmuebles('Inmuebles disponibles', i => i.estado_ocupacion === 'disponible')}
            />
            <KpiCard
              label="No disponibles"
              value={data.inmuebles_no_disponibles}
              icon={Building2}
              variant="default"
              onClick={() => abrirInmuebles('Inmuebles no disponibles', i => i.estado_ocupacion === 'reservado' || i.estado_ocupacion === 'no_disponible')}
            />
          </div>
        </section>

        {/* ── KPIs económicos ───────────────────────────────── */}
        <section style={{ marginTop: 24 }}>
          <SectionTitle>Posición económica</SectionTitle>
          <div className="grid gap-4 mt-3" style={{ gridTemplateColumns: '1fr 1fr 1fr', alignItems: 'start' }}>
            <div className="col-span-2 flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-4">
                <KpiCard
                  label="Facturas pendientes"
                  value={eur(data.facturas_pendientes_importe)}
                  icon={Receipt}
                  variant={data.facturas_pendientes > 0 ? 'warn' : 'default'}
                  onClick={() => abrirFacturas(
                    'Facturas pendientes de cobro',
                    f => ['emitida', 'cobro_parcial'].includes(f.estado) && f.pendiente > 0 && (!f.fecha_vencimiento || f.fecha_vencimiento >= HOY),
                  )}
                />
                <KpiCard
                  label="Facturas vencidas"
                  value={eur(data.facturas_vencidas_importe)}
                  icon={TrendingDown}
                  variant={data.facturas_vencidas > 0 ? 'danger' : 'ok'}
                  onClick={() => abrirFacturas(
                    'Facturas vencidas sin cobrar',
                    f => ['emitida', 'cobro_parcial'].includes(f.estado) && f.pendiente > 0 && !!f.fecha_vencimiento && f.fecha_vencimiento < HOY,
                  )}
                />
                <KpiCard
                  label="Gastos pendientes de pago"
                  value={eur(data.gastos_pendientes_importe)}
                  icon={ArrowUpFromLine}
                  variant={data.gastos_pendientes > 0 ? 'warn' : 'default'}
                  onClick={() => abrirGastos(
                    'Gastos pendientes de pago',
                    g => g.estado === 'registrado' && g.pendiente > 0 && (!g.fecha_vencimiento || g.fecha_vencimiento >= HOY),
                  )}
                />
                <KpiCard
                  label="Gastos vencidos"
                  value={eur(data.gastos_vencidos_importe)}
                  icon={TrendingUp}
                  variant={data.gastos_vencidos > 0 ? 'danger' : 'ok'}
                  onClick={() => abrirGastos(
                    'Gastos vencidos sin pagar',
                    g => g.estado === 'registrado' && g.pendiente > 0 && !!g.fecha_vencimiento && g.fecha_vencimiento < HOY,
                  )}
                />
              </div>
              {totalAlertas > 0 && (
                <div>
                  <SectionTitle>Alertas</SectionTitle>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <AlertRow
                      icon={Clock}
                      text="Facturas vencidas sin cobrar"
                      count={data.facturas_vencidas}
                      severity="danger"
                      onClick={() => navigate('/facturacion')}
                    />
                    <AlertRow
                      icon={Clock}
                      text="Gastos vencidos sin pagar"
                      count={data.gastos_vencidos}
                      severity="danger"
                      onClick={() => navigate('/gastos')}
                    />
                    <AlertRow
                      icon={RotateCcw}
                      text="Revisiones de renta próximas"
                      count={data.revisiones_proximas}
                      severity="warn"
                      onClick={() => navigate('/contratos')}
                    />
                    <AlertRow
                      icon={CalendarClock}
                      text="Contratos próximos a vencer"
                      count={data.contratos_por_vencer}
                      severity="warn"
                      onClick={() => navigate('/contratos')}
                    />
                    <AlertRow
                      icon={ClipboardList}
                      text="Previsiones de gasto pendientes"
                      count={data.previsiones_pendientes}
                      severity="info"
                      onClick={() => navigate('/gastos')}
                    />
                  </div>
                </div>
              )}
            </div>
            <div className="flex flex-col gap-4">
              <PanelGrafico
                anno={periodo.anno}
                ingresos={periodo.ingresos_anno}
                gastos={periodo.gastos_anno}
              />
              <div className="flex items-center justify-center gap-4 text-[11px] text-[#8b949e]">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: '#3fb950' }} />
                  Ingresos
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: '#f85149' }} />
                  Gastos
                </span>
              </div>
              <GraficoRentabilidad
                titularId={activoId ?? null}
                anio={anioGrafico}
                onAnio={setAnioGrafico}
              />
            </div>
          </div>
        </section>

        {/* Estado vacío — base de datos nueva */}
        {!loading && totalInmuebles === 0 && totalAlertas === 0 && (
          <EmptyState navigate={navigate} />
        )}

      </div>

      <Dialog open={drill !== null} onOpenChange={open => !open && setDrill(null)}>
        <DialogContent title={drill?.titulo ?? ''} description=""className="max-w-lg">
          {drillLoading ? (
            <div className="py-8 text-center text-[15px] text-[#484f58]">Cargando…</div>
          ) : !drill || drill.rows.length === 0 ? (
            <p className="py-4 text-[15px] text-[#484f58]">Sin resultados.</p>
          ) : (
            <div className="rounded-md border border-[#30363d] divide-y divide-[#21262d] max-h-96 overflow-y-auto" style={{ padding: '6px 12px' }}>
              {drill.rows.map(r => (
                <div key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-[15px]">
                  <div className="min-w-0">
                    <p className="text-[#e6edf3] truncate">{r.primary}</p>
                    {r.secondary && <p className="text-[14px] text-[#8b949e] truncate">{r.secondary}</p>}
                  </div>
                  {r.amount && <span className="text-[#e6edf3] font-medium tabular-nums shrink-0">{r.amount}</span>}
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">Cerrar</Button></DialogClose>
            {drill && (
              <Button size="sm" variant="primary" onClick={() => { navigate(drill.pagina); setDrill(null); }}>
                Ver en {drill.etiqueta}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Helpers ──────────────────────────────────────────────────

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[15px] font-semibold uppercase tracking-widest text-[#484f58]">
      {children}
    </h2>
  );
}

function PanelGrafico({ anno, ingresos, gastos }: { anno: string; ingresos: number; gastos: number }) {
  const [hover, setHover] = useState<'ingresos' | 'gastos' | null>(null);

  const cx = 100, cy = 100, ro = 88, ri = 44;
  const total = ingresos + gastos;

  function polar(r: number, deg: number) {
    const rad = (deg - 90) * Math.PI / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function donutSlice(startDeg: number, spanDeg: number): string {
    if (spanDeg <= 0) return '';
    // Gap mínimo para que el arco nunca cierre un círculo completo: tiene que ser
    // lo bastante grande para que, tras redondear a 2 decimales en f(), el punto
    // de inicio y el de fin del arco no coincidan (si coinciden, el navegador no
    // dibuja nada — un arco con inicio = fin es degenerado). 0.1° deja un hueco
    // imperceptible a esta escala pero con margen de sobra frente al redondeo.
    const span = Math.min(spanDeg, 359.9);
    const large = span > 180 ? 1 : 0;
    const os = polar(ro, startDeg);
    const oe = polar(ro, startDeg + span);
    const ie = polar(ri, startDeg + span);
    const is = polar(ri, startDeg);
    return `M ${f(os.x)} ${f(os.y)} A ${ro} ${ro} 0 ${large} 1 ${f(oe.x)} ${f(oe.y)} L ${f(ie.x)} ${f(ie.y)} A ${ri} ${ri} 0 ${large} 0 ${f(is.x)} ${f(is.y)} Z`;
  }

  function f(n: number) { return n.toFixed(2); }

  const ingDeg = total > 0 ? (ingresos / total) * 360 : 0;
  const gasDeg = total > 0 ? (gastos / total) * 360 : 0;

  const hoverColor = hover === 'ingresos' ? '#3fb950' : hover === 'gastos' ? '#f85149' : undefined;
  const hoverLabel = hover === 'ingresos' ? 'Ingresos' : hover === 'gastos' ? 'Gastos' : null;
  const hoverVal   = hover === 'ingresos' ? eur(ingresos) : hover === 'gastos' ? eur(gastos) : null;

  return (
    <div
      className="rounded-lg border border-[#30363d]"
      style={{ background: 'var(--color-surface)', width: '85%', margin: '0 auto' }}
    >
      <svg
        viewBox="0 0 200 200"
        style={{ display: 'block', width: '100%', aspectRatio: '1' }}
      >
        {total === 0 ? (
          <circle cx={cx} cy={cy} r={ro} fill="none" stroke="#30363d" strokeWidth={1.5} strokeDasharray="4 4" />
        ) : (
          <>
            <path
              d={donutSlice(0, ingDeg)}
              fill="#3fb950"
              opacity={hover === 'gastos' ? 0.35 : 1}
              style={{ cursor: 'default', transition: 'opacity 0.15s' }}
              onMouseEnter={() => setHover('ingresos')}
              onMouseLeave={() => setHover(null)}
            />
            <path
              d={donutSlice(ingDeg, gasDeg)}
              fill="#f85149"
              opacity={hover === 'ingresos' ? 0.35 : 1}
              style={{ cursor: 'default', transition: 'opacity 0.15s' }}
              onMouseEnter={() => setHover('gastos')}
              onMouseLeave={() => setHover(null)}
            />
          </>
        )}

        {/* Hueco central */}
        <circle cx={cx} cy={cy} r={ri} fill="var(--color-surface)" style={{ pointerEvents: 'none' }} />

        {/* Texto central */}
        {hoverLabel ? (
          <>
            <text x={cx} y={cy - 8} textAnchor="middle" fill={hoverColor} fontSize="14" fontFamily="inherit" fontWeight="600">
              {hoverLabel}
            </text>
            <text x={cx} y={cy + 12} textAnchor="middle" fill="var(--color-text)" fontSize="13" fontFamily="inherit" fontWeight="500">
              {hoverVal}
            </text>
          </>
        ) : (
          <text x={cx} y={cy + 5} textAnchor="middle" fill="#484f58" fontSize="13" fontFamily="inherit">
            {total === 0 ? 'Sin datos' : anno ? `${anno}` : ''}
          </text>
        )}
      </svg>
    </div>
  );
}

function GraficoRentabilidad({
  titularId, anio, onAnio,
}: {
  titularId: number | null;
  anio: number;
  onAnio: (a: number) => void;
}) {
  const [datos, setDatos] = useState<InformeIrpfInmueble[]>([]);
  const [loading, setLoading] = useState(false);
  const [tooltip, setTooltip] = useState<{ txt: string; x: number; y: number } | null>(null);
  const ANNO_HOY = new Date().getFullYear();

  const cargar = useCallback(() => {
    setLoading(true);
    setDatos([]);
    informes.irpf(titularId, anio)
      .then(r => setDatos(r.por_inmueble.filter(i => i.inmueble_id !== null)))
      .catch(() => setDatos([]))
      .finally(() => setLoading(false));
  }, [titularId, anio]);

  useEffect(() => { cargar(); }, [cargar]);

  const N = datos.length;
  const GROUP_W = 76;
  const BAR_W = 20;
  const BAR_GAP = 4;
  const CHART_H = 130;
  const PAD_T = 10;
  const PAD_B = 36;
  const PAD_X = 16;
  const svgW = Math.max(N * GROUP_W + PAD_X * 2, 260);
  const svgH = CHART_H + PAD_T + PAD_B;
  const maxVal = datos.length
    ? Math.max(...datos.flatMap(d => [d.ingresos_integros, d.gastos_deducibles]), 1)
    : 1;
  const baseline = PAD_T + CHART_H;

  function bh(val: number) {
    return val > 0 ? Math.max((val / maxVal) * CHART_H, 2) : 0;
  }

  return (
    <div className="rounded-lg border border-[#30363d]" style={{ background: 'var(--color-surface)' }}>
      <div className="flex items-center justify-between pt-4 pb-2" style={{ paddingLeft: '16px', paddingRight: '16px' }}>
        <span className="text-[11px] font-semibold uppercase tracking-widest text-[#484f58]" style={{ paddingLeft: '8px' }}>
          Ingresos y gastos por inmueble
        </span>
        <div className="flex items-center gap-3">
          <button
            onClick={cargar}
            disabled={loading}
            title="Actualizar"
            className="flex w-6 h-6 items-center justify-center rounded text-[#8b949e] hover:bg-[#30363d] hover:text-[#e6edf3] disabled:opacity-30"
          >
            <RotateCcw size={12} className={loading ? 'animate-spin' : ''} />
          </button>
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => onAnio(anio - 1)}
              className="flex w-6 h-6 items-center justify-center rounded text-[#8b949e] hover:bg-[#30363d] hover:text-[#e6edf3]"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="text-[13px] font-semibold text-[#e6edf3] w-10 text-center tabular-nums">
              {anio}
            </span>
            <button
              onClick={() => onAnio(anio + 1)}
              disabled={anio >= ANNO_HOY}
              className="flex w-6 h-6 items-center justify-center rounded text-[#8b949e] hover:bg-[#30363d] hover:text-[#e6edf3] disabled:opacity-30 disabled:cursor-default"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8 text-[14px] text-[#484f58]">Cargando…</div>
      ) : N === 0 ? (
        <div className="flex items-center justify-center py-8 text-[14px] text-[#484f58]">
          Sin datos para {anio}
        </div>
      ) : (
        <div className="overflow-x-auto pb-2" onMouseLeave={() => setTooltip(null)}>
          <svg
            width={svgW}
            height={svgH}
            style={{ display: 'block', minWidth: '100%' }}
          >
            {/* Grid lines */}
            {[0.25, 0.5, 0.75, 1].map(pct => (
              <line
                key={pct}
                x1={PAD_X} x2={svgW - PAD_X}
                y1={baseline - pct * CHART_H} y2={baseline - pct * CHART_H}
                stroke="#21262d" strokeWidth={1}
              />
            ))}
            {/* Baseline */}
            <line x1={PAD_X} x2={svgW - PAD_X} y1={baseline} y2={baseline} stroke="#30363d" strokeWidth={1} />

            {datos.map((d, i) => {
              const cx = PAD_X + i * GROUP_W + GROUP_W / 2;
              const ingX = cx - BAR_W - BAR_GAP / 2;
              const gasX = cx + BAR_GAP / 2;
              const ingH = bh(d.ingresos_integros);
              const gasH = bh(d.gastos_deducibles);
              const lbl = (d.codigo || '').slice(0, 8);
              return (
                <g key={String(d.inmueble_id)}>
                  <rect
                    x={ingX} y={baseline - ingH} width={BAR_W} height={ingH}
                    rx={2} fill="#3fb950" style={{ cursor: 'default' }}
                    onMouseEnter={() => setTooltip({
                      txt: `Ingresos: ${eur(d.ingresos_integros)}`,
                      x: ingX + BAR_W / 2,
                      y: baseline - ingH,
                    })}
                    onMouseLeave={() => setTooltip(null)}
                  />
                  <rect
                    x={gasX} y={baseline - gasH} width={BAR_W} height={gasH}
                    rx={2} fill="#f85149" style={{ cursor: 'default' }}
                    onMouseEnter={() => setTooltip({
                      txt: `Gastos: ${eur(d.gastos_deducibles)}`,
                      x: gasX + BAR_W / 2,
                      y: baseline - gasH,
                    })}
                    onMouseLeave={() => setTooltip(null)}
                  />
                  <text
                    x={cx} y={baseline + 15}
                    textAnchor="middle" fontSize="10" fill="#8b949e" fontFamily="inherit"
                  >
                    {lbl}
                  </text>
                  {d.direccion && (
                    <text
                      x={cx} y={baseline + 26}
                      textAnchor="middle" fontSize="9" fill="#484f58" fontFamily="inherit"
                    >
                      {d.direccion.slice(0, 12)}{d.direccion.length > 12 ? '…' : ''}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Tooltip */}
            {tooltip && (() => {
              const TW = 130, TH = 20;
              const tx = Math.max(PAD_X, Math.min(tooltip.x - TW / 2, svgW - PAD_X - TW));
              const ty = Math.max(4, tooltip.y - TH - 4);
              return (
                <g style={{ pointerEvents: 'none' }}>
                  <rect x={tx} y={ty} width={TW} height={TH} rx={3} fill="#0d1117" stroke="#30363d" strokeWidth={1} />
                  <text x={tx + TW / 2} y={ty + 13} textAnchor="middle" fontSize="11" fill="#e6edf3" fontFamily="inherit">
                    {tooltip.txt}
                  </text>
                </g>
              );
            })()}
          </svg>
        </div>
      )}
    </div>
  );
}

function EmptyState({ navigate }: { navigate: ReturnType<typeof useNavigate> }) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#30363d] py-12 gap-3"
    >
      <Building2 size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[16px] font-medium text-[#8b949e]">Sin datos todavía</p>
        <p className="text-[15px] text-[#484f58] mt-1">
          Empieza añadiendo un titular y tus primeros inmuebles
        </p>
      </div>
      <div className="flex gap-2 mt-1">
        <Button size="sm" variant="secondary" onClick={() => navigate('/titulares')}>
          Añadir titular
        </Button>
        <Button size="sm" variant="primary" onClick={() => navigate('/inmuebles')}>
          <Plus size={15} /> Añadir inmueble
        </Button>
      </div>
    </div>
  );
}
