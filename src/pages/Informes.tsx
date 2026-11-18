import { useEffect, useState } from 'react';
import { BarChart2, FileText, TrendingUp, Home, Euro, Download, Receipt, Building2, Users, AlertTriangle, Percent } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { message } from '@/components/ui/confirm-dialog';
import { KpiCard } from '@/components/dashboard/KpiCard';
import { useTitular } from '@/context/TitularContext';
import { informes, type InformeFacturacion, type FlujoCajaMensual, type InformeGastos, type InformeIrpf, type InformeOcupacion, type InformeRevisiones, type Modelo303, type Modelo303Linea } from '@/api';
import { eur, eurMc, fDate } from '@/lib/utils';

const INFORMES = [
  {
    id: 'facturacion',
    icono: Euro,
    titulo: 'Resumen de facturación',
    descripcion: 'Facturas emitidas, cobradas y pendientes por período. Desglose por inmueble y arrendatario.',
    categoria: 'Ingresos',
    disponible: true,
  },
  {
    id: 'flujo',
    icono: TrendingUp,
    titulo: 'Flujo de caja mensual',
    descripcion: 'Cobros vs. pagos mes a mes. Saldo neto acumulado del ejercicio.',
    categoria: 'Ingresos',
    disponible: true,
  },
  {
    id: 'gastos',
    icono: BarChart2,
    titulo: 'Gastos por categoría',
    descripcion: 'Distribución de gastos: mantenimiento, suministros, tributos, honorarios.',
    categoria: 'Gastos',
    disponible: true,
  },
  {
    id: 'irpf',
    icono: FileText,
    titulo: 'Informe de rendimientos (IRPF)',
    descripcion: 'Ingresos íntegros y gastos deducibles por inmueble. Base para la declaración anual.',
    categoria: 'Fiscal',
    disponible: true,
  },
  {
    id: 'ocupacion',
    icono: Home,
    titulo: 'Ocupación y disponibilidad',
    descripcion: 'Tasa de ocupación por inmueble y período. Días vacíos y rentabilidad sobre precio de adquisición.',
    categoria: 'Inmuebles',
    disponible: true,
  },
  {
    id: 'revisiones',
    icono: FileText,
    titulo: 'Revisiones de renta',
    descripcion: 'Historial de actualizaciones de renta. IPC aplicado vs. importe anterior.',
    categoria: 'Contratos',
    disponible: true,
  },
  {
    id: 'modelo303',
    icono: Percent,
    titulo: 'Modelo 303 (IVA trimestral)',
    descripcion: 'IVA devengado y deducible por tipo, con compensación de trimestres anteriores.',
    categoria: 'Fiscal',
    disponible: true,
  },
] as const;

const CATEGORIAS = ['Ingresos', 'Gastos', 'Fiscal', 'Inmuebles', 'Contratos'];

export function InformesPage() {
  const [abierto, setAbierto] = useState<string | null>(null);

  return (
    <>
      <PageHeader
        title="Informes"
        subtitle="Análisis y exportaciones"
        popoutRuta="/informes"
      />

      <div className="flex-1 overflow-y-auto py-5 space-y-8" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
        {CATEGORIAS.map(cat => {
          const lista = INFORMES.filter(i => i.categoria === cat);
          if (lista.length === 0) return null;
          return (
            <section key={cat}>
              <h2 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-3">
                {cat}
              </h2>
              <div className="grid grid-cols-2 gap-4 max-w-3xl">
                {lista.map(inf => {
                  const Icon = inf.icono;
                  const disponible = inf.disponible;
                  return (
                    <div key={inf.titulo}
                      onClick={disponible ? () => setAbierto(inf.id) : undefined}
                      className={`flex gap-3 rounded-lg border border-[#30363d] bg-[#161b22] select-none ${
                        disponible ? 'cursor-pointer hover:border-[#58a6ff]/50 transition-colors' : 'opacity-60 cursor-not-allowed'
                      }`}
                      style={{ padding: '16px' }}
                      title={disponible ? 'Ver informe' : 'Próximamente'}
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#21262d]">
                        <Icon size={17} className="text-[#58a6ff]" strokeWidth={1.5} />
                      </div>
                      <div>
                        <p className="text-[16px] font-medium text-[#e6edf3] leading-tight">{inf.titulo}</p>
                        <p className="mt-0.5 text-[15px] text-[#484f58] leading-snug">{inf.descripcion}</p>
                        <p className="mt-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">
                          {disponible ? 'Disponible' : 'Próximamente'}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <Dialog open={abierto === 'facturacion'} onOpenChange={open => !open && setAbierto(null)}>
        <DialogContent title="Resumen de facturación" description="Facturas emitidas, cobradas y pendientes por período" className="max-w-3xl">
          <InformeFacturacionView />
        </DialogContent>
      </Dialog>

      <Dialog open={abierto === 'flujo'} onOpenChange={open => !open && setAbierto(null)}>
        <DialogContent title="Flujo de caja mensual" description="Cobros vs. pagos mes a mes, saldo neto acumulado del ejercicio" className="max-w-3xl">
          <InformeFlujoCajaView />
        </DialogContent>
      </Dialog>

      <Dialog open={abierto === 'gastos'} onOpenChange={open => !open && setAbierto(null)}>
        <DialogContent title="Gastos por categoría" description="Distribución de gastos por categoría en el período" className="max-w-3xl">
          <InformeGastosView />
        </DialogContent>
      </Dialog>

      <Dialog open={abierto === 'irpf'} onOpenChange={open => !open && setAbierto(null)}>
        <DialogContent title="Informe de rendimientos (IRPF)" description="Ingresos íntegros y gastos deducibles por inmueble" className="max-w-3xl">
          <InformeIrpfView />
        </DialogContent>
      </Dialog>

      <Dialog open={abierto === 'ocupacion'} onOpenChange={open => !open && setAbierto(null)}>
        <DialogContent title="Ocupación y disponibilidad" description="Tasa de ocupación, días vacíos y rentabilidad por inmueble" className="max-w-5xl">
          <InformeOcupacionView />
        </DialogContent>
      </Dialog>

      <Dialog open={abierto === 'revisiones'} onOpenChange={open => !open && setAbierto(null)}>
        <DialogContent title="Revisiones de renta" description="Historial de actualizaciones de renta confirmadas" className="max-w-3xl">
          <InformeRevisionesView />
        </DialogContent>
      </Dialog>

      <Dialog open={abierto === 'modelo303'} onOpenChange={open => !open && setAbierto(null)}>
        <DialogContent title="Modelo 303 (IVA trimestral)" description="IVA devengado y deducible por tipo, con compensación de trimestres anteriores" className="max-w-3xl">
          <InformeModelo303View />
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Informe: Resumen de facturación ───────────────────────────

function primerDiaAnio() {
  return `${new Date().getFullYear()}-01-01`;
}
function ultimoDiaAnio() {
  return `${new Date().getFullYear()}-12-31`;
}

function InformeFacturacionView() {
  const { activoId } = useTitular();
  const [desde, setDesde] = useState(primerDiaAnio());
  const [hasta, setHasta] = useState(ultimoDiaAnio());
  const [data, setData] = useState<InformeFacturacion | null>(null);
  const [loading, setLoading] = useState(true);
  const [generando, setGenerando] = useState(false);

  useEffect(() => {
    setLoading(true);
    informes.facturacion({ titularId: activoId, desde, hasta })
      .then(setData)
      .catch(e => message(e?.mensaje ?? String(e), { title: 'No se pudo cargar el informe', kind: 'error' }))
      .finally(() => setLoading(false));
  }, [activoId, desde, hasta]);

  async function generarPdf() {
    setGenerando(true);
    try {
      await informes.facturacionPdf({ titularId: activoId, desde, hasta });
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo generar el PDF', kind: 'error' });
    } finally {
      setGenerando(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-4">
        <Input label="Desde" type="date" value={desde} onChange={e => setDesde(e.target.value)} />
        <Input label="Hasta" type="date" value={hasta} onChange={e => setHasta(e.target.value)} />
      </div>

      {loading || !data ? (
        <div className="flex items-center justify-center py-12 text-[#484f58] text-[15px]">Cargando…</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <KpiCard label="Facturas incluidas" value={data.resumen.num_facturas} icon={Receipt} />
            <KpiCard label="Total facturado" value={eur(data.resumen.total_facturado)} icon={Euro} />
            <KpiCard label="Total cobrado" value={eur(data.resumen.total_cobrado)} icon={Euro} variant="ok" />
            <KpiCard label="Total pendiente" value={eur(data.resumen.total_pendiente)} icon={Euro} variant={data.resumen.total_pendiente > 0 ? 'warn' : 'default'} />
          </div>

          <section>
            <h3 className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-2">
              <Building2 size={14} /> Por inmueble
            </h3>
            {data.por_inmueble.length === 0 ? (
              <p className="text-[14px] text-[#484f58]">Sin facturas en este período.</p>
            ) : (
              <div className="rounded-lg border border-[#30363d]" style={{ padding: '10px 12px' }}>
                <table className="w-full text-[14px]">
                  <thead className="sticky top-0 z-10 bg-[#0d1117]">
                    <tr className="border-b border-[#30363d] text-left bg-[#161b22]">
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Inmueble</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Nº</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Facturado</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Cobrado</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Pendiente</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.por_inmueble.map(fila => (
                      <tr key={fila.inmueble_id} className="border-b border-[#21262d] last:border-b-0">
                        <td className="px-4 py-3 text-[#e6edf3]">{fila.direccion ?? fila.codigo} <span className="text-[#484f58]">({fila.codigo})</span></td>
                        <td className="px-4 py-3 text-right text-[#8b949e]">{fila.num_facturas}</td>
                        <td className="px-4 py-3 text-right text-[#e6edf3]">{eur(fila.facturado)}</td>
                        <td className="px-4 py-3 text-right text-[#3fb950]">{eur(fila.cobrado)}</td>
                        <td className="px-4 py-3 text-right text-[#d29922]">{eur(fila.pendiente)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section>
            <h3 className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-2">
              <Users size={14} /> Por arrendatario
            </h3>
            {data.por_arrendatario.length === 0 ? (
              <p className="text-[14px] text-[#484f58]">Sin facturas en este período.</p>
            ) : (
              <div className="rounded-lg border border-[#30363d]" style={{ padding: '10px 12px' }}>
                <table className="w-full text-[14px]">
                  <thead className="sticky top-0 z-10 bg-[#0d1117]">
                    <tr className="border-b border-[#30363d] text-left bg-[#161b22]">
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Arrendatario</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Nº</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Facturado</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Cobrado</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Pendiente</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.por_arrendatario.map(fila => (
                      <tr key={fila.arrendatario_id} className="border-b border-[#21262d] last:border-b-0">
                        <td className="px-4 py-3 text-[#e6edf3]">{fila.nombre}</td>
                        <td className="px-4 py-3 text-right text-[#8b949e]">{fila.num_facturas}</td>
                        <td className="px-4 py-3 text-right text-[#e6edf3]">{eur(fila.facturado)}</td>
                        <td className="px-4 py-3 text-right text-[#3fb950]">{eur(fila.cobrado)}</td>
                        <td className="px-4 py-3 text-right text-[#d29922]">{eur(fila.pendiente)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <DialogFooter>
        <Button variant="primary" size="sm" onClick={generarPdf} disabled={generando || loading}>
          <Download size={14} /> {generando ? 'Generando…' : 'Generar PDF'}
        </Button>
      </DialogFooter>
    </div>
  );
}

// ── Informe: Flujo de caja mensual ────────────────────────────

const MESES_ABR = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function InformeFlujoCajaView() {
  const { activoId } = useTitular();
  const [anio, setAnio] = useState(new Date().getFullYear());
  const [data, setData] = useState<FlujoCajaMensual | null>(null);
  const [loading, setLoading] = useState(true);
  const [generando, setGenerando] = useState(false);

  useEffect(() => {
    setLoading(true);
    informes.flujoCaja(activoId, anio)
      .then(setData)
      .catch(e => message(e?.mensaje ?? String(e), { title: 'No se pudo cargar el informe', kind: 'error' }))
      .finally(() => setLoading(false));
  }, [activoId, anio]);

  async function generarPdf() {
    setGenerando(true);
    try {
      await informes.flujoCajaPdf(activoId, anio);
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo generar el PDF', kind: 'error' });
    } finally {
      setGenerando(false);
    }
  }

  const maxValor = data ? Math.max(1, ...data.meses.flatMap(m => [m.cobros, m.pagos])) : 1;

  return (
    <div className="flex flex-col gap-5">
      <div className="max-w-[160px]">
        <Input
          label="Ejercicio"
          type="number"
          value={anio}
          onChange={e => setAnio(Number(e.target.value) || new Date().getFullYear())}
        />
      </div>

      {loading || !data ? (
        <div className="flex items-center justify-center py-12 text-[#484f58] text-[15px]">Cargando…</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <KpiCard label="Total cobrado" value={eur(data.total_cobros)} icon={TrendingUp} variant="ok" />
            <KpiCard label="Total pagado" value={eur(data.total_pagos)} icon={TrendingUp} variant="danger" />
            <KpiCard label="Saldo neto" value={eur(data.total_neto)} icon={Euro} variant={data.total_neto >= 0 ? 'ok' : 'danger'} />
          </div>

          <section>
            <div className="flex items-center gap-4 mb-2">
              <h3 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Cobros vs. pagos</h3>
              <span className="flex items-center gap-1.5 text-[12px] text-[#8b949e]">
                <span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#3fb950]" /> Cobros
              </span>
              <span className="flex items-center gap-1.5 text-[12px] text-[#8b949e]">
                <span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#f85149]" /> Pagos
              </span>
            </div>
            <div className="flex items-end gap-2 rounded-lg border border-[#30363d] bg-[#161b22] px-3 pt-4" style={{ height: '140px' }}>
              {data.meses.map(m => (
                <div key={m.mes} className="flex-1 flex flex-col items-center justify-end h-full gap-0.5" title={`${MESES_ABR[m.mes - 1]}: cobros ${eur(m.cobros)}, pagos ${eur(m.pagos)}`}>
                  <div className="flex items-end gap-0.5 w-full justify-center" style={{ height: '100px' }}>
                    <div className="w-[7px] rounded-t-sm bg-[#3fb950]" style={{ height: `${Math.max(2, (m.cobros / maxValor) * 100)}px` }} />
                    <div className="w-[7px] rounded-t-sm bg-[#f85149]" style={{ height: `${Math.max(2, (m.pagos / maxValor) * 100)}px` }} />
                  </div>
                  <span className="text-[11px] text-[#484f58]">{MESES_ABR[m.mes - 1]}</span>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-2">Detalle mensual</h3>
            <div className="rounded-lg border border-[#30363d]" style={{ padding: '10px 12px' }}>
              <table className="w-full text-[14px]">
                <thead>
                  <tr className="border-b border-[#30363d] text-left bg-[#161b22]">
                    <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Mes</th>
                    <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Cobros</th>
                    <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Pagos</th>
                    <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Neto</th>
                    <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Saldo acumulado</th>
                  </tr>
                </thead>
                <tbody>
                  {data.meses.map(m => (
                    <tr key={m.mes} className="border-b border-[#21262d] last:border-b-0">
                      <td className="px-4 py-3 text-[#e6edf3]">{MESES_ABR[m.mes - 1]}</td>
                      <td className="px-4 py-3 text-right text-[#3fb950]">{eur(m.cobros)}</td>
                      <td className="px-4 py-3 text-right text-[#f85149]">{eur(m.pagos)}</td>
                      <td className={`px-4 py-3 text-right ${m.neto >= 0 ? 'text-[#e6edf3]' : 'text-[#f85149]'}`}>{eur(m.neto)}</td>
                      <td className={`px-4 py-3 text-right font-medium ${m.saldo_acumulado >= 0 ? 'text-[#e6edf3]' : 'text-[#f85149]'}`}>{eur(m.saldo_acumulado)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <DialogFooter>
        <Button variant="primary" size="sm" onClick={generarPdf} disabled={generando || loading}>
          <Download size={14} /> {generando ? 'Generando…' : 'Generar PDF'}
        </Button>
      </DialogFooter>
    </div>
  );
}

// ── Informe: Gastos por categoría ─────────────────────────────

function InformeGastosView() {
  const { activoId } = useTitular();
  const [desde, setDesde] = useState(primerDiaAnio());
  const [hasta, setHasta] = useState(ultimoDiaAnio());
  const [data, setData] = useState<InformeGastos | null>(null);
  const [loading, setLoading] = useState(true);
  const [generando, setGenerando] = useState(false);

  useEffect(() => {
    setLoading(true);
    informes.gastos({ titularId: activoId, desde, hasta })
      .then(setData)
      .catch(e => message(e?.mensaje ?? String(e), { title: 'No se pudo cargar el informe', kind: 'error' }))
      .finally(() => setLoading(false));
  }, [activoId, desde, hasta]);

  async function generarPdf() {
    setGenerando(true);
    try {
      await informes.gastosPdf({ titularId: activoId, desde, hasta });
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo generar el PDF', kind: 'error' });
    } finally {
      setGenerando(false);
    }
  }

  const maxTotal = data ? Math.max(1, ...data.por_categoria.map(c => c.total)) : 1;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-4">
        <Input label="Desde" type="date" value={desde} onChange={e => setDesde(e.target.value)} />
        <Input label="Hasta" type="date" value={hasta} onChange={e => setHasta(e.target.value)} />
      </div>

      {loading || !data ? (
        <div className="flex items-center justify-center py-12 text-[#484f58] text-[15px]">Cargando…</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <KpiCard label="Gastos incluidos" value={data.resumen.num_gastos} icon={Receipt} />
            <KpiCard label="Total gastado" value={eur(data.resumen.total_gastado)} icon={Euro} />
            <KpiCard label="Total pagado" value={eur(data.resumen.total_pagado)} icon={Euro} variant="ok" />
            <KpiCard label="Total pendiente" value={eur(data.resumen.total_pendiente)} icon={Euro} variant={data.resumen.total_pendiente > 0 ? 'warn' : 'default'} />
          </div>

          <section>
            <h3 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-3">
              Distribución por categoría
            </h3>
            {data.por_categoria.length === 0 ? (
              <p className="text-[14px] text-[#484f58]">Sin gastos en este período.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {data.por_categoria.map(cat => {
                  const pct = data.resumen.total_gastado > 0 ? (cat.total / data.resumen.total_gastado) * 100 : 0;
                  return (
                    <div key={cat.categoria_id ?? 'sin-categoria'}>
                      <div className="flex items-baseline justify-between mb-1">
                        <span className="text-[14px] font-medium text-[#e6edf3]">{cat.nombre}</span>
                        <span className="text-[13px] text-[#8b949e]">
                          {eur(cat.total)} · {pct.toFixed(1)}% · {cat.num_gastos} gasto{cat.num_gastos !== 1 ? 's' : ''}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#21262d] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#58a6ff]"
                          style={{ width: `${Math.max(1.5, (cat.total / maxTotal) * 100)}%` }}
                        />
                      </div>
                      {cat.pendiente > 0 && (
                        <p className="mt-1 text-[12px] text-[#d29922]">Pendiente de pagar: {eur(cat.pendiente)}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      <DialogFooter>
        <Button variant="primary" size="sm" onClick={generarPdf} disabled={generando || loading}>
          <Download size={14} /> {generando ? 'Generando…' : 'Generar PDF'}
        </Button>
      </DialogFooter>
    </div>
  );
}

// ── Informe: Rendimientos (IRPF) ──────────────────────────────

function InformeIrpfView() {
  const { activoId } = useTitular();
  const [anio, setAnio] = useState(new Date().getFullYear());
  const [data, setData] = useState<InformeIrpf | null>(null);
  const [loading, setLoading] = useState(true);
  const [generando, setGenerando] = useState(false);

  useEffect(() => {
    setLoading(true);
    informes.irpf(activoId, anio)
      .then(setData)
      .catch(e => message(e?.mensaje ?? String(e), { title: 'No se pudo cargar el informe', kind: 'error' }))
      .finally(() => setLoading(false));
  }, [activoId, anio]);

  async function generarPdf() {
    setGenerando(true);
    try {
      await informes.irpfPdf(activoId, anio);
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo generar el PDF', kind: 'error' });
    } finally {
      setGenerando(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-2.5 rounded-lg border border-[#d29922]/40 bg-[#d29922]/10" style={{ padding: '16px' }}>
        <AlertTriangle size={16} className="text-[#d29922] shrink-0 mt-0.5" />
        <p className="text-[13px] text-[#d29922] leading-snug">
          Base orientativa, no una declaración lista para presentar. No incluye reducciones legales
          (p. ej. vivienda habitual, art. 23 LIRPF), amortización del inmueble ni el límite de gastos
          de financiación. Revísalo con tu asesor fiscal antes de usarlo.
        </p>
      </div>

      <div className="max-w-[160px]">
        <Input
          label="Ejercicio"
          type="number"
          value={anio}
          onChange={e => setAnio(Number(e.target.value) || new Date().getFullYear())}
        />
      </div>

      {loading || !data ? (
        <div className="flex items-center justify-center py-12 text-[#484f58] text-[15px]">Cargando…</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <KpiCard label="Ingresos íntegros" value={eur(data.resumen.total_ingresos)} icon={Euro} />
            <KpiCard label="Gastos deducibles" value={eur(data.resumen.total_gastos)} icon={Euro} />
            <KpiCard label="Rendimiento" value={eur(data.resumen.total_rendimiento)} icon={Euro} variant={data.resumen.total_rendimiento >= 0 ? 'ok' : 'danger'} />
            <KpiCard label="Retenciones soportadas" value={eur(data.resumen.retenciones_soportadas)} icon={Receipt} sub="A cuenta del IRPF" />
          </div>

          <section>
            <h3 className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-2">
              <Building2 size={14} /> Por inmueble
            </h3>
            {data.por_inmueble.length === 0 ? (
              <p className="text-[14px] text-[#484f58]">Sin ingresos ni gastos imputados a inmuebles en este ejercicio.</p>
            ) : (
              <div className="rounded-lg border border-[#30363d]" style={{ padding: '10px 12px' }}>
                <table className="w-full text-[14px]">
                  <thead className="sticky top-0 z-10 bg-[#0d1117]">
                    <tr className="border-b border-[#30363d] text-left bg-[#161b22]">
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Inmueble</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Ingresos</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Gastos</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Rendimiento</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.por_inmueble.map(fila => (
                      <tr key={fila.inmueble_id ?? 'sin-inmueble'} className={`border-b border-[#21262d] last:border-b-0 ${fila.inmueble_id === null ? 'bg-[#161b22]' : ''}`}>
                        <td className="px-4 py-3 text-[#e6edf3]">
                          {fila.inmueble_id === null
                            ? <span className="italic text-[#8b949e]">{fila.direccion}</span>
                            : <>{fila.direccion ?? fila.codigo} <span className="text-[#484f58]">({fila.codigo})</span></>
                          }
                        </td>
                        <td className="px-4 py-3 text-right text-[#e6edf3]">{fila.ingresos_integros > 0 ? eur(fila.ingresos_integros) : '—'}</td>
                        <td className="px-4 py-3 text-right text-[#e6edf3]">{fila.gastos_deducibles > 0 ? eur(fila.gastos_deducibles) : '—'}</td>
                        <td className={`px-4 py-3 text-right font-medium ${fila.rendimiento_neto_previo >= 0 ? 'text-[#3fb950]' : 'text-[#f85149]'}`}>{eur(fila.rendimiento_neto_previo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <DialogFooter>
        <Button variant="primary" size="sm" onClick={generarPdf} disabled={generando || loading}>
          <Download size={14} /> {generando ? 'Generando…' : 'Generar PDF'}
        </Button>
      </DialogFooter>
    </div>
  );
}

// ── Informe: Ocupación y disponibilidad ───────────────────────

function InformeOcupacionView() {
  const { activoId } = useTitular();
  const [desde, setDesde] = useState(primerDiaAnio());
  const [hasta, setHasta] = useState(ultimoDiaAnio());
  const [data, setData] = useState<InformeOcupacion | null>(null);
  const [loading, setLoading] = useState(true);
  const [generando, setGenerando] = useState(false);

  useEffect(() => {
    setLoading(true);
    informes.ocupacion({ titularId: activoId, desde, hasta })
      .then(setData)
      .catch(e => message(e?.mensaje ?? String(e), { title: 'No se pudo cargar el informe', kind: 'error' }))
      .finally(() => setLoading(false));
  }, [activoId, desde, hasta]);

  async function generarPdf() {
    setGenerando(true);
    try {
      await informes.ocupacionPdf({ titularId: activoId, desde, hasta });
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo generar el PDF', kind: 'error' });
    } finally {
      setGenerando(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-4">
        <Input label="Desde" type="date" value={desde} onChange={e => setDesde(e.target.value)} />
        <Input label="Hasta" type="date" value={hasta} onChange={e => setHasta(e.target.value)} />
      </div>

      {loading || !data ? (
        <div className="flex items-center justify-center py-12 text-[#484f58] text-[15px]">Cargando…</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <KpiCard label="Tasa de ocupación media" value={`${data.resumen.tasa_ocupacion_media.toFixed(1)}%`} icon={Home} sub={`${data.resumen.dias_periodo} días en el período`} />
            <KpiCard label="Ingresos" value={eur(data.resumen.total_ingresos)} icon={Euro} />
            <KpiCard label="Gastos" value={eur(data.resumen.total_gastos)} icon={Euro} />
          </div>

          <section>
            <h3 className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-2">
              <Building2 size={14} /> Por inmueble
            </h3>
            {data.por_inmueble.length === 0 ? (
              <p className="text-[14px] text-[#484f58]">No hay inmuebles activos para este titular.</p>
            ) : (
              <div className="rounded-lg border border-[#30363d]" style={{ padding: '10px 12px' }}>
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 z-10 bg-[#0d1117]">
                    <tr className="border-b border-[#30363d] text-left bg-[#161b22]">
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-wide text-[#484f58] whitespace-nowrap">Inmueble</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-wide text-[#484f58] whitespace-nowrap">Ocupación</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-wide text-[#484f58] text-right leading-tight">Días<br/>vacíos</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-wide text-[#484f58] text-right whitespace-nowrap">Ingresos</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-wide text-[#484f58] text-right whitespace-nowrap">Gastos</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-wide text-[#484f58] text-right leading-tight">Rent.<br/>neta/año</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-wide text-[#484f58] text-right leading-tight">Rent.<br/>acumulada</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.por_inmueble.map(fila => (
                      <tr key={fila.inmueble_id} className="border-b border-[#21262d] last:border-b-0">
                        <td className="px-4 py-3 text-[#e6edf3]">{fila.direccion ?? fila.codigo} <span className="text-[#484f58]">({fila.codigo})</span></td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 rounded-full bg-[#21262d] overflow-hidden shrink-0">
                              <div className="h-full rounded-full bg-[#3fb950]" style={{ width: `${fila.tasa_ocupacion}%` }} />
                            </div>
                            <span className="text-[#8b949e]">{fila.tasa_ocupacion.toFixed(0)}%</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right text-[#8b949e]">{fila.dias_vacios}</td>
                        <td className="px-4 py-3 text-right text-[#e6edf3]">{eur(fila.ingresos)}</td>
                        <td className="px-4 py-3 text-right text-[#e6edf3]">{eur(fila.gastos)}</td>
                        <td className="px-4 py-3 text-right text-[#8b949e]">
                          {fila.rentabilidad_neta_anual !== null ? `${fila.rentabilidad_neta_anual.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-4 py-3 text-right text-[#8b949e]" title="Histórico + período de este informe, sin anualizar">
                          {fila.rentabilidad_acumulada_total !== null ? `${fila.rentabilidad_acumulada_total.toFixed(1)}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-2 text-[12px] text-[#484f58]">
              La rentabilidad neta anualizada se calcula sobre el precio de adquisición del inmueble (editable en
              Inmuebles → Editar → "Datos de adquisición"); si no está registrado, se muestra "—".
            </p>
          </section>
        </>
      )}

      <DialogFooter>
        <Button variant="primary" size="sm" onClick={generarPdf} disabled={generando || loading}>
          <Download size={14} /> {generando ? 'Generando…' : 'Generar PDF'}
        </Button>
      </DialogFooter>
    </div>
  );
}

// ── Informe: Revisiones de renta ──────────────────────────────

function InformeRevisionesView() {
  const { activoId } = useTitular();
  const [desde, setDesde] = useState(primerDiaAnio());
  const [hasta, setHasta] = useState(ultimoDiaAnio());
  const [data, setData] = useState<InformeRevisiones | null>(null);
  const [loading, setLoading] = useState(true);
  const [generando, setGenerando] = useState(false);

  useEffect(() => {
    setLoading(true);
    informes.revisiones({ titularId: activoId, desde, hasta })
      .then(setData)
      .catch(e => message(e?.mensaje ?? String(e), { title: 'No se pudo cargar el informe', kind: 'error' }))
      .finally(() => setLoading(false));
  }, [activoId, desde, hasta]);

  async function generarPdf() {
    setGenerando(true);
    try {
      await informes.revisionesPdf({ titularId: activoId, desde, hasta });
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo generar el PDF', kind: 'error' });
    } finally {
      setGenerando(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-4">
        <Input label="Desde" type="date" value={desde} onChange={e => setDesde(e.target.value)} />
        <Input label="Hasta" type="date" value={hasta} onChange={e => setHasta(e.target.value)} />
      </div>

      {loading || !data ? (
        <div className="flex items-center justify-center py-12 text-[#484f58] text-[15px]">Cargando…</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <KpiCard label="Revisiones confirmadas" value={data.resumen.num_revisiones} icon={Receipt} />
            <KpiCard
              label="Variación media"
              value={data.resumen.variacion_media_pct != null ? `${data.resumen.variacion_media_pct >= 0 ? '+' : ''}${data.resumen.variacion_media_pct.toFixed(1)}%` : '—'}
              icon={Euro}
              variant={data.resumen.variacion_media_pct != null && data.resumen.variacion_media_pct < 0 ? 'danger' : 'ok'}
            />
          </div>

          <section>
            <h3 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-2">Historial</h3>
            {data.revisiones.length === 0 ? (
              <p className="text-[14px] text-[#484f58]">
                Sin revisiones confirmadas en este período. Las revisiones se proponen y confirman desde Contratos
                (botón <Percent size={12} className="inline" />).
              </p>
            ) : (
              <div className="rounded-lg border border-[#30363d]" style={{ padding: '10px 12px' }}>
                <table className="w-full text-[14px]">
                  <thead className="sticky top-0 z-10 bg-[#0d1117]">
                    <tr className="border-b border-[#30363d] text-left bg-[#161b22]">
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Fecha</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Contrato</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Índice</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Anterior</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Nuevo</th>
                      <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Var.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.revisiones.map(r => (
                      <tr key={r.revision_id} className="border-b border-[#21262d] last:border-b-0">
                        <td className="px-4 py-3 text-[#e6edf3]">{fDate(r.fecha_efecto)}</td>
                        <td className="px-4 py-3 text-[#e6edf3]">
                          {r.inmueble_direccion ?? r.contrato_codigo} <span className="text-[#484f58]">({r.contrato_codigo})</span>
                          {r.arrendatario_nombre && <span className="block text-[12px] text-[#8b949e]">{r.arrendatario_nombre}</span>}
                        </td>
                        <td className="px-4 py-3 text-[#8b949e]">{r.indice_referencia ?? '—'}</td>
                        <td className="px-4 py-3 text-right text-[#8b949e]">{r.importe_anterior != null ? eurMc(r.importe_anterior) : '—'}</td>
                        <td className="px-4 py-3 text-right text-[#e6edf3] font-medium">{eurMc(r.importe_nuevo)}</td>
                        <td className={`px-4 py-3 text-right font-medium ${r.variacion_pct != null && r.variacion_pct < 0 ? 'text-[#f85149]' : 'text-[#3fb950]'}`}>
                          {r.variacion_pct != null ? `${r.variacion_pct >= 0 ? '+' : ''}${r.variacion_pct.toFixed(1)}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <DialogFooter>
        <Button variant="primary" size="sm" onClick={generarPdf} disabled={generando || loading}>
          <Download size={14} /> {generando ? 'Generando…' : 'Generar PDF'}
        </Button>
      </DialogFooter>
    </div>
  );
}

// ── Informe: Modelo 303 (IVA trimestral) ──────────────────────

function trimestreActual(): number {
  return Math.floor(new Date().getMonth() / 3) + 1;
}

function pct(centesimas: number): string {
  return `${(centesimas / 100).toFixed(centesimas % 100 === 0 ? 0 : 2)} %`;
}

interface DetallePanel {
  titulo: string;
  lineas: Modelo303Linea[];
}

function InformeModelo303View() {
  const { activoId, activo } = useTitular();
  const [anio, setAnio] = useState(new Date().getFullYear());
  const [trimestre, setTrimestre] = useState(trimestreActual());
  const [data, setData] = useState<Modelo303 | null>(null);
  const [loading, setLoading] = useState(false);
  const [detalle, setDetalle] = useState<DetallePanel | null>(null);

  useEffect(() => {
    if (activoId == null) { setData(null); return; }
    setLoading(true);
    informes.modelo303(activoId, anio, trimestre)
      .then(setData)
      .catch(e => message(e?.mensaje ?? String(e), { title: 'No se pudo calcular el modelo 303', kind: 'error' }))
      .finally(() => setLoading(false));
  }, [activoId, anio, trimestre]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-2.5 rounded-lg border border-[#d29922]/40 bg-[#d29922]/10" style={{ padding: '16px' }}>
        <AlertTriangle size={16} className="text-[#d29922] shrink-0 mt-0.5" />
        <p className="text-[13px] text-[#d29922] leading-snug">
          Cálculo orientativo (régimen general, devengo): no sustituye la presentación oficial.
          No aplica prorrata de deducción ni distingue bienes de inversión — usa el % deducible
          que conste en cada gasto. Revísalo con tu asesor fiscal antes de presentarlo.
        </p>
      </div>

      {activoId == null ? (
        <p className="text-[14px] text-[#484f58]">
          El modelo 303 se calcula por NIF. Selecciona un titular en la barra lateral.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Ejercicio" type="number" value={anio} onChange={e => setAnio(Number(e.target.value))} />
            <Select label="Trimestre" value={trimestre} onChange={e => setTrimestre(Number(e.target.value))}>
              <SelectOption value="1">1T (enero – marzo)</SelectOption>
              <SelectOption value="2">2T (abril – junio)</SelectOption>
              <SelectOption value="3">3T (julio – septiembre)</SelectOption>
              <SelectOption value="4">4T (octubre – diciembre)</SelectOption>
            </Select>
          </div>

          {loading || !data ? (
            <div className="flex items-center justify-center py-12 text-[#484f58] text-[15px]">Cargando…</div>
          ) : (
            <>
              <p className="text-[13px] text-[#484f58]">
                {activo?.nombre} · período {fDate(data.desde)} – {fDate(data.hasta)}
              </p>

              <section>
                <h3 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-2">
                  IVA devengado (repercutido en ventas)
                </h3>
                {data.devengado_por_tipo.length === 0 ? (
                  <p className="text-[14px] text-[#484f58]">Sin operaciones gravadas en este período.</p>
                ) : (
                  <div className="rounded-lg border border-[#30363d]" style={{ padding: '10px 12px' }}>
                    <table className="w-full text-[14px]">
                      <thead className="sticky top-0 z-10 bg-[#0d1117]">
                        <tr className="border-b border-[#30363d] text-left bg-[#161b22]">
                          <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Tipo</th>
                          <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Base imponible</th>
                          <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Cuota</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.devengado_por_tipo.map(t => (
                          <tr key={t.tipo_iva} className="border-b border-[#21262d] last:border-b-0">
                            <td className="px-4 py-3 text-[#e6edf3]">{pct(t.tipo_iva)}</td>
                            <td className="px-4 py-3 text-right text-[#8b949e] cursor-pointer hover:text-[#58a6ff] transition-colors" title="Ver operaciones"
                              onClick={() => setDetalle({ titulo: `IVA devengado ${pct(t.tipo_iva)} — base imponible`, lineas: t.lineas })}>
                              {eur(t.base)}
                            </td>
                            <td className="px-4 py-3 text-right text-[#e6edf3] font-medium cursor-pointer hover:text-[#58a6ff] transition-colors" title="Ver operaciones"
                              onClick={() => setDetalle({ titulo: `IVA devengado ${pct(t.tipo_iva)} — cuota`, lineas: t.lineas })}>
                              {eur(t.cuota)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-[#30363d] font-medium">
                          <td className="px-4 py-3 text-[#e6edf3]">Total</td>
                          <td className="px-4 py-3 text-right text-[#e6edf3]">{eur(data.total_base_devengada)}</td>
                          <td className="px-4 py-3 text-right text-[#e6edf3]">{eur(data.total_cuota_devengada)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
                {data.base_exenta_no_sujeta !== 0 && (
                  <p className="mt-2 text-[13px] text-[#484f58]">
                    Informativo: {eur(data.base_exenta_no_sujeta)} en operaciones exentas o no sujetas
                    (sin derecho a deducción), no incluidas en los totales anteriores.
                  </p>
                )}
              </section>

              <section>
                <h3 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-2">
                  IVA deducible (soportado en compras)
                </h3>
                {data.deducible_por_tipo.length === 0 ? (
                  <p className="text-[14px] text-[#484f58]">Sin gastos con IVA deducible en este período.</p>
                ) : (
                  <div className="rounded-lg border border-[#30363d]" style={{ padding: '10px 12px' }}>
                    <table className="w-full text-[14px]">
                      <thead className="sticky top-0 z-10 bg-[#0d1117]">
                        <tr className="border-b border-[#30363d] text-left bg-[#161b22]">
                          <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Tipo</th>
                          <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Base imponible</th>
                          <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Cuota</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.deducible_por_tipo.map(t => (
                          <tr key={t.tipo_iva} className="border-b border-[#21262d] last:border-b-0">
                            <td className="px-4 py-3 text-[#e6edf3]">{pct(t.tipo_iva)}</td>
                            <td className="px-4 py-3 text-right text-[#8b949e] cursor-pointer hover:text-[#58a6ff] transition-colors" title="Ver operaciones"
                              onClick={() => setDetalle({ titulo: `IVA deducible ${pct(t.tipo_iva)} — base imponible`, lineas: t.lineas })}>
                              {eur(t.base)}
                            </td>
                            <td className="px-4 py-3 text-right text-[#e6edf3] font-medium cursor-pointer hover:text-[#58a6ff] transition-colors" title="Ver operaciones"
                              onClick={() => setDetalle({ titulo: `IVA deducible ${pct(t.tipo_iva)} — cuota`, lineas: t.lineas })}>
                              {eur(t.cuota)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-[#30363d] font-medium">
                          <td className="px-4 py-3 text-[#e6edf3]">Total</td>
                          <td className="px-4 py-3 text-right text-[#e6edf3]">{eur(data.total_base_deducible)}</td>
                          <td className="px-4 py-3 text-right text-[#e6edf3]">{eur(data.total_cuota_deducible)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
                {data.cuota_iva_no_deducible !== 0 && (
                  <p className="mt-2 text-[13px] text-[#484f58]">
                    Informativo: {eur(data.cuota_iva_no_deducible)} de IVA soportado no deducible, excluido de la liquidación.
                  </p>
                )}
              </section>

              <section className="rounded-lg border border-[#30363d]" style={{ padding: '14px 16px' }}>
                <div className="flex items-center justify-between text-[14px]">
                  <span className="text-[#8b949e]">IVA devengado − IVA deducible (resultado del trimestre)</span>
                  <span className="font-medium text-[#e6edf3]">{eur(data.resultado_periodo)}</span>
                </div>
                {data.compensacion_periodos_anteriores !== 0 && (
                  <div className="flex items-center justify-between text-[14px] mt-1.5">
                    <span className="text-[#8b949e]">Compensación de trimestres anteriores del ejercicio</span>
                    <span className="font-medium text-[#e6edf3]">−{eur(data.compensacion_periodos_anteriores)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between text-[16px] mt-2.5 pt-2.5 border-t border-[#30363d]">
                  <span className="font-semibold text-[#e6edf3]">Resultado de la liquidación</span>
                  <span className={`font-semibold ${data.resultado_liquidacion > 0 ? 'text-[#f85149]' : data.resultado_liquidacion < 0 ? 'text-[#3fb950]' : 'text-[#e6edf3]'}`}>
                    {eur(data.resultado_liquidacion)}
                  </span>
                </div>
                <p className="mt-1.5 text-[13px] text-[#484f58]">
                  {data.resultado_liquidacion > 0
                    ? 'A ingresar.'
                    : data.resultado_liquidacion < 0
                      ? `A compensar en períodos siguientes${trimestre === 4 ? ', o a devolver si se solicita en este 4T' : ''}.`
                      : 'Sin resultado a ingresar ni a compensar.'}
                  {data.credito_pendiente_siguiente !== 0 &&
                    ` Queda un crédito de ${eur(data.credito_pendiente_siguiente)} pendiente de compensar en trimestres futuros.`}
                </p>
              </section>
            </>
          )}
        </>
      )}

      {/* Panel flotante de detalle de operaciones */}
      <Dialog open={detalle !== null} onOpenChange={open => { if (!open) setDetalle(null); }}>
        <DialogContent title={detalle?.titulo ?? ''} description="Operaciones que componen este importe" className="max-w-2xl">
          {detalle && detalle.lineas.length === 0 ? (
            <p className="text-[14px] text-[#484f58]">Sin operaciones individuales disponibles.</p>
          ) : detalle && (
            <div className="rounded-lg border border-[#30363d]" style={{ padding: '10px 12px' }}>
              <table className="w-full text-[14px]">
                <thead>
                  <tr className="border-b border-[#30363d] text-left bg-[#161b22]">
                    <th className="px-3 py-2.5 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Código</th>
                    <th className="px-3 py-2.5 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Fecha</th>
                    <th className="px-3 py-2.5 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Concepto</th>
                    <th className="px-3 py-2.5 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Base</th>
                    <th className="px-3 py-2.5 text-[12px] font-semibold uppercase tracking-widest text-[#484f58] text-right">Cuota</th>
                  </tr>
                </thead>
                <tbody>
                  {detalle.lineas.map((l, i) => (
                    <tr key={i} className="border-b border-[#21262d] last:border-b-0">
                      <td className="px-3 py-2.5 font-mono text-[13px] text-[#8b949e]">{l.codigo}</td>
                      <td className="px-3 py-2.5 text-[#8b949e] whitespace-nowrap">{fDate(l.fecha)}</td>
                      <td className="px-3 py-2.5 text-[#e6edf3] truncate max-w-[200px]">{l.concepto ?? '—'}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#8b949e]">{eur(l.base)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-medium text-[#e6edf3]">{eur(l.cuota)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-[#30363d] font-medium">
                    <td colSpan={3} className="px-3 py-2.5 text-[#e6edf3]">Total</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[#e6edf3]">{eur(detalle.lineas.reduce((s, l) => s + l.base, 0))}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[#e6edf3]">{eur(detalle.lineas.reduce((s, l) => s + l.cuota, 0))}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
