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
  BookOpen,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  label:  string;
  path:   string;
  icon:   LucideIcon;
  group?: 'principal' | 'economico' | 'sistema';
}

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
  { label: 'Contabilidad',    path: '/contabilidad',   icon: BookOpen,        group: 'economico' },
  // Sistema
  { label: 'Titulares',       path: '/titulares',      icon: UserCog,         group: 'sistema' },
  { label: 'Informes',        path: '/informes',       icon: BarChart3,       group: 'sistema' },
  { label: 'Configuración',   path: '/configuracion',  icon: Settings,        group: 'sistema' },
];
