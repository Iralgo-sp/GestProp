import { Routes, Route, Navigate } from 'react-router-dom';
import { Shell } from '@/components/layout/Shell';
import { DashboardPage }     from '@/pages/Dashboard';
import { InmueblesPage }     from '@/pages/Inmuebles';
import { TitularesPage }     from '@/pages/Titulares';
import { ArrendatariosPage } from '@/pages/Arrendatarios';
import { ContratosPage }     from '@/pages/Contratos';
import { FacturacionPage }   from '@/pages/Facturacion';
import { CobrosPage }        from '@/pages/Cobros';
import { GastosPage }        from '@/pages/Gastos';
import { PagosPage }         from '@/pages/Pagos';
import { ProveedoresPage }   from '@/pages/Proveedores';
import { InformesPage }      from '@/pages/Informes';
import { ConfiguracionPage } from '@/pages/Configuracion';
import { ContabilidadPage }  from '@/pages/Contabilidad';

export default function App() {
  return (
    <Shell>
      <Routes>
        <Route path="/"                element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard"       element={<DashboardPage />} />
        <Route path="/inmuebles/*"     element={<InmueblesPage />} />
        <Route path="/contratos/*"     element={<ContratosPage />} />
        <Route path="/arrendatarios/*" element={<ArrendatariosPage />} />
        <Route path="/facturacion/*"   element={<FacturacionPage />} />
        <Route path="/cobros/*"        element={<CobrosPage />} />
        <Route path="/gastos/*"        element={<GastosPage />} />
        <Route path="/pagos/*"         element={<PagosPage />} />
        <Route path="/proveedores/*"   element={<ProveedoresPage />} />
        <Route path="/contabilidad/*"  element={<ContabilidadPage />} />
        <Route path="/titulares/*"     element={<TitularesPage />} />
        <Route path="/informes/*"      element={<InformesPage />} />
        <Route path="/configuracion"   element={<ConfiguracionPage />} />
      </Routes>
    </Shell>
  );
}
