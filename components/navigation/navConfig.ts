import type { ComponentType } from 'react';
import {
  Users,
  LayoutDashboard,
  Settings,
  User,
  BookOpen,
  MoreHorizontal,
  BarChart3,
  KanbanSquare,
  Inbox,
  CheckSquare,
  Sparkles,
} from 'lucide-react';

export type PrimaryNavId = 'inbox' | 'boards' | 'contacts' | 'activities' | 'audits' | 'more';

export interface PrimaryNavItem {
  id: PrimaryNavId;
  label: string;
  /** Route to navigate. For "more", this is omitted because it opens a menu/sheet. */
  href?: string;
  icon: ComponentType<{ className?: string }>;
}

export const PRIMARY_NAV: PrimaryNavItem[] = [
  { id: 'inbox', label: 'Caixa de Entrada', href: '/inbox', icon: Inbox },
  { id: 'boards', label: 'Captação', href: '/pipeline', icon: KanbanSquare },
  { id: 'activities', label: 'Tarefas', href: '/activities', icon: CheckSquare },
  { id: 'contacts', label: 'Candidatos', href: '/contacts', icon: Users },
  { id: 'audits', label: 'Auditoria', href: '/audits', icon: Sparkles },
  { id: 'more', label: 'Mais', icon: MoreHorizontal },
];

export type SecondaryNavId = 'dashboard' | 'reports' | 'settings' | 'profile' | 'guia';

export interface SecondaryNavItem {
  id: SecondaryNavId;
  label: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
}

/** Mirrors non-primary destinations available in the desktop sidebar/user menu. */
export const SECONDARY_NAV: SecondaryNavItem[] = [
  { id: 'dashboard', label: 'Visão Geral', href: '/dashboard', icon: LayoutDashboard },
  { id: 'reports', label: 'Análise Gestora', href: '/reports', icon: BarChart3 },
  { id: 'guia', label: 'Guia de uso', href: '/guia', icon: BookOpen },
  { id: 'settings', label: 'Configurações', href: '/settings', icon: Settings },
  { id: 'profile', label: 'Perfil', href: '/profile', icon: User },
];
