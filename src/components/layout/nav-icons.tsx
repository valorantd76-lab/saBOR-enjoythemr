"use client";

import {
  ArrowLeftRight, BarChart3, Building2, CalendarClock, CreditCard, FileClock, Gauge, LayoutDashboard,
  PiggyBank, Settings, Shapes, Target, UserRound, Users, Wallet, Layers,
} from "lucide-react";

export const NAV_ICONS = {
  dashboard: LayoutDashboard,
  transactions: ArrowLeftRight,
  accounts: Wallet,
  cards: CreditCard,
  bills: CalendarClock,
  categories: Shapes,
  budgets: PiggyBank,
  goals: Target,
  reports: BarChart3,
  profile: UserRound,
  admin: Gauge,
  clients: Users,
  plans: Layers,
  audit: FileClock,
  settings: Settings,
  company: Building2,
} as const;

export type NavIcon = keyof typeof NAV_ICONS;
