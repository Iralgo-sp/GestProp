import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2, Receipt, ArrowDownToLine, ArrowUpFromLine,
  RotateCcw, CalendarClock, Clock, ClipboardList,
  Plus, TrendingDown, TrendingUp,
} from 'lucide-react';

import { PageHeader }  from '@/components/layout/PageHeader';
import { KpiCard }     from '@/components/dashboard/KpiCard';
import { AlertRow }    from '@/components/dashboard/AlertRow';
import { Button }      from '@/components/ui/button';
import { dashboard, type ResumenDashboard } from '@/api';
import { eur }         from '@/lib/utils';
import { useTitular }  from '@/context/TitularContext';

const EMPTY: ResumenDashboard = {
  inmuebles_ocupados: 0, inmuebles_disponibles: 0, inmuebles_no_disponibles: 0,
  facturas_vencidas: 0,  facturas_vencidas_importe: 0,
  facturas_pendientes: 0, facturas_pendientes_importe: 0,
  gastos_vencidos: 0,    gastos_vencidos_importe: 0,
  gastos_pendientes: 0,  gastos_pendientes_importe: 0,
  revisiones_proximas: 0, contratos_por_vencer: 0, previsiones_pendientes: 0,
};

export function DashboardPage() {
  const [data, setData]   = useState<ResumenDashboard>(EMPTY);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { activoId } = useTitular();

  useEffect(() => {
    setLoading(true);
    dashboard.resumen(activoId)
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [activoId]);

  const totalInmuebles = data.inmuebles_ocupados + data.inmuebles_disponibles + data.inmuebles_no_disponibles;
  const totalAlertas   = data.facturas_vencidas + data.gastos_vencidos +
                         data.revisiones_proximas + data.contratos_por_vencer +
                         data.previsiones_pendientes;

  return (
    <>
      <PageHeader
        title="Cuadro de mando"
        subtitle={loading ? '' : `${totalInmuebles} inmuebles · ${totalAlertas} alertas`}
        actions={
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => navigate('/cobros')}>
              <ArrowDownToLine size={13} /> Cobro
            </Button>
            <Button size="sm" variant="secondary" onClick={() => navigate('/gastos')}>
              <ArrowUpFromLine size={13} /> Gasto
            </Button>
            <Button size="sm" variant="primary" onClick={() => navigate('/facturacion')}>
              <Plus size={13} /> Factura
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
              sub={totalInmuebles ? `${Math.round(data.inmuebles_ocupados / totalInmuebles * 100)} % del total` : undefined}
              icon={Building2}
              variant="ok"
            />
            <KpiCard
              label="Disponibles"
              value={data.inmuebles_disponibles}
              icon={Building2}
              variant={data.inmuebles_disponibles > 0 ? 'warn' : 'ok'}
            />
            <KpiCard
              label="No disponibles"
              value={data.inmuebles_no_disponibles}
              icon={Building2}
              variant="default"
            />
          </div>
        </section>

        {/* ── KPIs económicos ───────────────────────────────── */}
        <section>
          <SectionTitle>Posición económica</SectionTitle>
          <div className="grid grid-cols-2 gap-4 mt-3">
            <KpiCard
              label="Facturas pendientes"
              value={eur(data.facturas_pendientes_importe)}
              sub={`${data.facturas_pendientes} factura${data.facturas_pendientes !== 1 ? 's' : ''}`}
              icon={Receipt}
              variant={data.facturas_pendientes > 0 ? 'warn' : 'default'}
            />
            <KpiCard
              label="Facturas vencidas"
              value={eur(data.facturas_vencidas_importe)}
              sub={`${data.facturas_vencidas} factura${data.facturas_vencidas !== 1 ? 's' : ''}`}
              icon={TrendingDown}
              variant={data.facturas_vencidas > 0 ? 'danger' : 'ok'}
            />
            <KpiCard
              label="Gastos pendientes de pago"
              value={eur(data.gastos_pendientes_importe)}
              sub={`${data.gastos_pendientes} gasto${data.gastos_pendientes !== 1 ? 's' : ''}`}
              icon={ArrowUpFromLine}
              variant={data.gastos_pendientes > 0 ? 'warn' : 'default'}
            />
            <KpiCard
              label="Gastos vencidos"
              value={eur(data.gastos_vencidos_importe)}
              sub={`${data.gastos_vencidos} gasto${data.gastos_vencidos !== 1 ? 's' : ''}`}
              icon={TrendingUp}
              variant={data.gastos_vencidos > 0 ? 'danger' : 'ok'}
            />
          </div>
        </section>

        {/* ── Alertas ───────────────────────────────────────── */}
        {totalAlertas > 0 && (
          <section>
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
          </section>
        )}

        {/* Estado vacío — base de datos nueva */}
        {!loading && totalInmuebles === 0 && totalAlertas === 0 && (
          <EmptyState navigate={navigate} />
        )}

      </div>
    </>
  );
}

// ── Helpers ──────────────────────────────────────────────────

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">
      {children}
    </h2>
  );
}

function EmptyState({ navigate }: { navigate: ReturnType<typeof useNavigate> }) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#30363d] py-12 gap-3"
    >
      <Building2 size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[15px] font-medium text-[#8b949e]">Sin datos todavía</p>
        <p className="text-[13px] text-[#484f58] mt-1">
          Empieza añadiendo un titular y tus primeros inmuebles
        </p>
      </div>
      <div className="flex gap-2 mt-1">
        <Button size="sm" variant="secondary" onClick={() => navigate('/titulares')}>
          Añadir titular
        </Button>
        <Button size="sm" variant="primary" onClick={() => navigate('/inmuebles')}>
          <Plus size={13} /> Añadir inmueble
        </Button>
      </div>
    </div>
  );
}
