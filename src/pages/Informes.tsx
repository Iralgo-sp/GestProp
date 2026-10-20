import { BarChart2, FileText, TrendingUp, Home, Euro } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';

const INFORMES = [
  {
    icono: Euro,
    titulo: 'Resumen de facturación',
    descripcion: 'Facturas emitidas, cobradas y pendientes por período. Desglose por inmueble y arrendatario.',
    categoria: 'Ingresos',
    disponible: false,
  },
  {
    icono: TrendingUp,
    titulo: 'Flujo de caja mensual',
    descripcion: 'Cobros vs. pagos mes a mes. Saldo neto acumulado del ejercicio.',
    categoria: 'Ingresos',
    disponible: false,
  },
  {
    icono: BarChart2,
    titulo: 'Gastos por categoría',
    descripcion: 'Distribución de gastos: mantenimiento, suministros, tributos, honorarios.',
    categoria: 'Gastos',
    disponible: false,
  },
  {
    icono: FileText,
    titulo: 'Informe de rendimientos (IRPF)',
    descripcion: 'Ingresos íntegros y gastos deducibles por inmueble. Base para la declaración anual.',
    categoria: 'Fiscal',
    disponible: false,
  },
  {
    icono: Home,
    titulo: 'Ocupación y disponibilidad',
    descripcion: 'Tasa de ocupación por inmueble y período. Días vacíos y rentabilidad sobre precio de adquisición.',
    categoria: 'Inmuebles',
    disponible: false,
  },
  {
    icono: FileText,
    titulo: 'Revisiones de renta',
    descripcion: 'Historial de actualizaciones de renta. IPC aplicado vs. importe anterior.',
    categoria: 'Contratos',
    disponible: false,
  },
];

const CATEGORIAS = ['Ingresos', 'Gastos', 'Fiscal', 'Inmuebles', 'Contratos'];

export function InformesPage() {
  return (
    <>
      <PageHeader
        title="Informes"
        subtitle="Análisis y exportaciones"
      />

      <div className="flex-1 overflow-y-auto px-8 py-5 space-y-8">
        {CATEGORIAS.map(cat => {
          const lista = INFORMES.filter(i => i.categoria === cat);
          if (lista.length === 0) return null;
          return (
            <section key={cat}>
              <h2 className="text-[11px] font-semibold uppercase tracking-widest text-[#484f58] mb-3">
                {cat}
              </h2>
              <div className="grid grid-cols-2 gap-4 max-w-3xl">
                {lista.map(inf => {
                  const Icon = inf.icono;
                  return (
                    <div key={inf.titulo}
                      className="flex gap-3 rounded-lg border border-[#30363d] bg-[#161b22] p-4 opacity-60 cursor-not-allowed select-none"
                      title="Próximamente"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#21262d]">
                        <Icon size={16} className="text-[#58a6ff]" strokeWidth={1.5} />
                      </div>
                      <div>
                        <p className="text-[14px] font-medium text-[#e6edf3] leading-tight">{inf.titulo}</p>
                        <p className="mt-0.5 text-[13px] text-[#484f58] leading-snug">{inf.descripcion}</p>
                        <p className="mt-2 text-[11px] font-semibold uppercase tracking-widest text-[#484f58]">
                          Próximamente
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        <section className="max-w-3xl">
          <div className="rounded-lg border border-dashed border-[#30363d] p-5 text-center">
            <p className="text-[14px] text-[#484f58]">
              Los informes se generarán a partir de los datos de contratos, facturas, cobros y gastos registrados.
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
