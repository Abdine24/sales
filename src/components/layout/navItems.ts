import {
  ChartNoAxesColumn,
  Calculator,
  Package,
  Users,
  Truck,
  Tags,
  IdCard,
  Settings,
  ReceiptText,
} from 'lucide-react';
import type { ComponentType } from 'react';

export type NavPage = 'dashboard' | 'pos' | 'ventes' | 'stock' | 'clients' | 'fournisseurs' | 'categories' | 'personnel' | 'settings';

export interface NavItem {
  id: NavPage;
  label: string;
  /** Libellé court de la barre d'onglets du bas (place très limitée). */
  short: string;
  icon: ComponentType<{ className?: string }>;
}

const ITEMS: Record<NavPage, NavItem> = {
  dashboard: { id: 'dashboard', label: 'Tableau de bord', short: 'Bilan', icon: ChartNoAxesColumn },
  pos: { id: 'pos', label: 'Caisse', short: 'Caisse', icon: Calculator },
  ventes: { id: 'ventes', label: 'Ventes', short: 'Ventes', icon: ReceiptText },
  stock: { id: 'stock', label: 'Stock', short: 'Stock', icon: Package },
  clients: { id: 'clients', label: 'Clients', short: 'Clients', icon: Users },
  fournisseurs: { id: 'fournisseurs', label: 'Fournisseurs', short: 'Fournisseurs', icon: Truck },
  categories: { id: 'categories', label: 'Catégories', short: 'Catégories', icon: Tags },
  personnel: { id: 'personnel', label: 'Personnel', short: 'Personnel', icon: IdCard },
  settings: { id: 'settings', label: 'Paramètres', short: 'Paramètres', icon: Settings },
};

export const titrePage = (page: NavPage) => ITEMS[page].label;

/** Ordre de la sidebar : la hiérarchie logique du menu. */
export const SIDEBAR_ORDER: NavItem[] = (
  ['dashboard', 'pos', 'ventes', 'stock', 'clients', 'fournisseurs', 'categories', 'personnel', 'settings'] as NavPage[]
).map((id) => ITEMS[id]);

/** Ordre de la barre du bas (mobile) : la fréquence d'usage réelle en boutique, caisse en tête. */
export const BOTTOM_NAV_ORDER: NavItem[] = (
  ['pos', 'ventes', 'stock', 'dashboard', 'clients', 'fournisseurs', 'categories', 'personnel', 'settings'] as NavPage[]
).map((id) => ITEMS[id]);
