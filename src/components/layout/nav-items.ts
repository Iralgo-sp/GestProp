import {
  LayoutDashboard,
  Building2,
  FileText,
  Users,
  Receipt,
  ArrowDownToLine,
  ArrowUpFromLine,
  Wallet,
  Truck,
  UserCog,
  BarChart3,
  Settings,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  label:  string;
  path:   string;
  icon:   LucideIcon;
  group?: 'principal' | 'economico' | 'sistema';
}

const IS_HOMECORE = import.meta.env.VITE_HOMECORE === '1';

export const NAV_ITEMS: NavItem[] = [
  // Principal
  { label: 'Cuadro de mando', path: '/dashboard',      icon: LayoutDashboard, group: 'principal' },
  { label: 'Inmuebles',       path: '/inmuebles',      icon: Building2,       group: 'principal' },
  { label: 'Contratos',       path: '/contratos',      icon: FileText,        group: 'principal' },
  { label: 'Arrendatarios',   path: '/arrendatarios',  icon: Users,           group: 'principal' },
  // Económico
  { label: 'Facturación',     path: '/facturacion',    icon: Receipt,         group: 'economico' },
  { label: 'Cobros',          path: '/cobros',         icon: ArrowDownToLine, group: 'economico' },
  { label: 'Gastos',          path: '/gastos',         icon: ArrowUpFromLine, group: 'economico' },
  { label: 'Pagos',           path: '/pagos',          icon: Wallet,          group: 'economico' },
  { label: 'Proveedores',     path: '/proveedores',    icon: Truck,           group: 'economico' },
  // Sistema
  // En HomeCore: Titulares y Configuración están en la pantalla principal del lanzador
  ...(!IS_HOMECORE ? [
    { label: 'Titulares', path: '/titulares', icon: UserCog, group: 'sistema' as const },
  ] : []),
  { label: 'Informes',    path: '/informes', icon: BarChart3, group: 'sistema' },
  ...(!IS_HOMECORE ? [
    { label: 'Configuración', path: '/configuracion', icon: Settings, group: 'sistema' as const },
  ] : []),
];
