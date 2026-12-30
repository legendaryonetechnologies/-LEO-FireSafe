import React, { useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  CalendarClock,
  Wrench,
  FileCheck2,
  Package,
  ReceiptIndianRupee,
  Bot,
  MessageSquareText,
  BarChart3,
  Settings,
  Search,
  Bell,
  Moon,
  Sun,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  UserCheck,
  MapPin,
} from 'lucide-react';
import { computeDashboardKPIs } from '../../domain/calculations';
import { getRoleDefinition, hasPermission, ROLE_DEFINITIONS } from '../../domain/permissions';
import type { ModuleKey, RoleId } from '../../domain/types';
import { useAppStore } from '../../store/useAppStore';
import { cn } from '../../utils/format';
import { BrandLogo } from '../ui/BrandLogo';
import { ToastStack } from '../ui/primitives';

interface NavItem {
  to: string;
  label: string;
  module: ModuleKey;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', module: 'dashboard', icon: LayoutDashboard, group: 'Overview' },
  { to: '/sites-equipment', label: 'Sites & Equipment', module: 'sites_equipment', icon: Building2, group: 'Operations' },
  { to: '/contracts', label: 'Contracts & Schedules', module: 'contracts', icon: CalendarClock, group: 'Operations' },
  { to: '/service-records', label: 'Service & Refills', module: 'service_records', icon: Wrench, group: 'Operations' },
  { to: '/inspections', label: 'Inspection Docs', module: 'inspections', icon: FileCheck2, group: 'Documentation' },
  { to: '/inventory', label: 'Inventory & Workshop', module: 'inventory', icon: Package, group: 'Supply & Finance' },
  { to: '/billing', label: 'Billing & Renewals', module: 'billing', icon: ReceiptIndianRupee, group: 'Supply & Finance' },
  { to: '/assistant', label: 'Local Assistant Demo', module: 'assistant', icon: Bot, group: 'Tools & Insights' },
  { to: '/communications', label: 'Communications Demo', module: 'communications', icon: MessageSquareText, group: 'Tools & Insights' },
  { to: '/reports', label: 'Report Centre', module: 'reports', icon: BarChart3, group: 'Tools & Insights' },
  { to: '/settings', label: 'Settings & Data', module: 'settings', icon: Settings, group: 'Administration' },
];

const GROUPS = ['Overview', 'Operations', 'Documentation', 'Supply & Finance', 'Tools & Insights', 'Administration'];

export function AppShell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    db,
    activeRole,
    activeBranchId,
    sidebarCollapsed,
    globalSearch,
    toasts,
    setActiveRole,
    setActiveBranchId,
    toggleSidebar,
    setGlobalSearch,
    dismissToast,
    toggleTheme,
  } = useAppStore();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);

  const roleDef = getRoleDefinition(activeRole);
  const kpis = useMemo(() => computeDashboardKPIs(db, activeBranchId), [db, activeBranchId]);

  const currentNav = NAV_ITEMS.find((item) =>
    item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)
  );
  const canViewCurrent = currentNav ? hasPermission(activeRole, currentNav.module, 'view') : true;

  const visibleNav = NAV_ITEMS.filter((item) => hasPermission(activeRole, item.module, 'view'));

  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: { label: string; sub: string; route: string; type: string }[] = [];
    for (const eq of db.equipment) {
      if (eq.assetCode.toLowerCase().includes(q) || eq.serial.toLowerCase().includes(q) || eq.equipmentTypeLabel.toLowerCase().includes(q)) {
        results.push({ label: eq.assetCode, sub: `${eq.equipmentTypeLabel} · ${eq.serial}`, route: `/sites-equipment?asset=${eq.id}`, type: 'Asset' });
      }
    }
    for (const c of db.customers) {
      if (c.name.toLowerCase().includes(q) || c.refCode.toLowerCase().includes(q)) {
        results.push({ label: c.name, sub: c.refCode, route: `/sites-equipment?tab=customers`, type: 'Customer' });
      }
    }
    for (const con of db.contracts) {
      if (con.agreementCode.toLowerCase().includes(q)) {
        results.push({ label: con.agreementCode, sub: `${con.serviceFrequency} · ${con.status}`, route: `/contracts?id=${con.id}`, type: 'Contract' });
      }
    }
    for (const sr of db.serviceRecords) {
      if (sr.workOrderCode.toLowerCase().includes(q) || sr.technician.toLowerCase().includes(q)) {
        results.push({ label: sr.workOrderCode, sub: `${sr.serviceCategory} · ${sr.status}`, route: `/service-records?id=${sr.id}`, type: 'Work Order' });
      }
    }
    for (const doc of db.inspections) {
      if (doc.docCode.toLowerCase().includes(q)) {
        results.push({ label: doc.docCode, sub: `${doc.status} · ${doc.documentVersion}`, route: `/inspections?id=${doc.id}`, type: 'Doc' });
      }
    }
    for (const inv of db.invoices) {
      if (inv.invoiceCode.toLowerCase().includes(q)) {
        results.push({ label: inv.invoiceCode, sub: `${inv.docType} · ${inv.status}`, route: `/billing?id=${inv.id}`, type: 'Billing' });
      }
    }
    return results.slice(0, 8);
  }, [globalSearch, db]);

  const alertCount = kpis.equipmentOverdue + kpis.documentReviewsPending + kpis.renewalsUpcoming + kpis.lowStockSkus;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-zinc-900 text-zinc-100">
      <div className={cn('flex items-center gap-2.5 border-b border-zinc-800 px-3.5 py-3.5', sidebarCollapsed && 'justify-center px-2')}>
        <BrandLogo size="sm" />
        {!sidebarCollapsed && (
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-tight text-white">{db.settings.companyName}</div>
            <div className="truncate text-[10px] font-medium text-zinc-400">Powered by Legendary One</div>
          </div>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
        {GROUPS.map((group) => {
          const items = visibleNav.filter((i) => i.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group}>
              {!sidebarCollapsed && (
                <div className="mb-1 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  {group}
                </div>
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      onClick={() => setMobileOpen(false)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors',
                          sidebarCollapsed && 'justify-center px-2',
                          isActive
                            ? 'bg-red-600 text-white shadow-xs'
                            : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-zinc-800 p-2.5">
        {!sidebarCollapsed && (
          <div className="mb-2 rounded-lg bg-zinc-800/80 px-2.5 py-2 text-[10px] leading-relaxed text-zinc-400">
            <span className="font-semibold text-zinc-200">Demo Mode Only:</span> Fictional local data. Not a live fire safety or compliance system.
          </div>
        )}
        <button
          type="button"
          onClick={toggleSidebar}
          className="hidden w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-700/80 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white lg:flex cursor-pointer"
        >
          {sidebarCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <><ChevronLeft className="h-3.5 w-3.5" /> Collapse</>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-zinc-50 dark:bg-zinc-950">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'no-print hidden shrink-0 transition-[width] duration-200 lg:sticky lg:top-0 lg:block lg:h-screen',
          sidebarCollapsed ? 'w-16' : 'w-60'
        )}
      >
        {sidebarContent}
      </aside>

      {/* Mobile drawer sidebar */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-zinc-950/60" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 h-full w-64 shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-2 top-3 rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-zinc-200 bg-white/95 px-4 backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-900/95">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 lg:hidden dark:text-zinc-300 dark:hover:bg-zinc-800"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-1.5 text-xs text-zinc-500 sm:flex dark:text-zinc-400">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">LEO FireSafe</span>
              <span>/</span>
              <span className="truncate font-medium text-red-600 dark:text-red-400">{currentNav?.label ?? 'Workspace'}</span>
            </div>
          </div>

          {/* Global search */}
          <div className="relative hidden max-w-xs flex-1 md:block lg:max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
            <input
              type="search"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              placeholder="Search assets, WO, docs, invoices…"
              className="h-8 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-red-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-500/15 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            {searchFocused && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 top-9 z-40 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
                {searchResults.map((r, i) => (
                  <button
                    key={`${r.type}-${r.label}-${i}`}
                    type="button"
                    onMouseDown={() => {
                      navigate(r.route);
                      setGlobalSearch('');
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-zinc-900 dark:text-zinc-100">{r.label}</div>
                      <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">{r.sub}</div>
                    </div>
                    <span className="ml-2 shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      {r.type}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Branch selector */}
            <div className="hidden items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 sm:flex dark:border-zinc-700 dark:bg-zinc-950">
              <MapPin className="h-3.5 w-3.5 text-red-600" />
              <select
                value={activeBranchId}
                onChange={(e) => setActiveBranchId(e.target.value)}
                aria-label="Select active branch"
                className="bg-transparent text-xs font-medium text-zinc-800 focus:outline-none dark:text-zinc-100"
              >
                <option value="all">All Branches</option>
                {db.branches.filter((b) => b.active).map((b) => (
                  <option key={b.id} value={b.id}>{b.code} — {b.city}</option>
                ))}
              </select>
            </div>

            {/* Role switcher */}
            <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-950" title="Demo roles — not secure authentication">
              <UserCheck className="h-3.5 w-3.5 text-zinc-500" />
              <select
                value={activeRole}
                onChange={(e) => setActiveRole(e.target.value as RoleId)}
                aria-label="Switch demo role"
                className="max-w-[130px] bg-transparent text-xs font-medium text-zinc-800 focus:outline-none dark:text-zinc-100"
              >
                {ROLE_DEFINITIONS.map((r) => (
                  <option key={r.id} value={r.id}>{r.shortLabel}</option>
                ))}
              </select>
            </div>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-zinc-200 p-1.5 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
              aria-label="Toggle light or dark mode"
            >
              {db.settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative rounded-lg border border-zinc-200 p-1.5 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
                aria-label="Local reminders and notifications"
              >
                <Bell className="h-4 w-4" />
                {alertCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {alertCount > 9 ? '9+' : alertCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 top-10 z-40 w-80 rounded-xl border border-zinc-200 bg-white p-3 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Local Alerts &amp; Due Items</span>
                    <button type="button" onClick={() => setNotifOpen(false)} className="text-[11px] text-zinc-500 hover:text-zinc-900 cursor-pointer">Close</button>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <button type="button" onClick={() => { navigate('/sites-equipment?filter=overdue'); setNotifOpen(false); }} className="flex w-full items-center justify-between rounded-lg bg-red-50 px-2.5 py-2 text-left text-red-800 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 cursor-pointer">
                      <span>Overdue equipment dates</span><span className="font-bold">{kpis.equipmentOverdue}</span>
                    </button>
                    <button type="button" onClick={() => { navigate('/inspections'); setNotifOpen(false); }} className="flex w-full items-center justify-between rounded-lg bg-amber-50 px-2.5 py-2 text-left text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300 cursor-pointer">
                      <span>Document reviews pending</span><span className="font-bold">{kpis.documentReviewsPending}</span>
                    </button>
                    <button type="button" onClick={() => { navigate('/contracts'); setNotifOpen(false); }} className="flex w-full items-center justify-between rounded-lg bg-blue-50 px-2.5 py-2 text-left text-blue-800 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300 cursor-pointer">
                      <span>Upcoming contract renewals</span><span className="font-bold">{kpis.renewalsUpcoming}</span>
                    </button>
                    <button type="button" onClick={() => { navigate('/inventory'); setNotifOpen(false); }} className="flex w-full items-center justify-between rounded-lg bg-zinc-100 px-2.5 py-2 text-left text-zinc-800 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer">
                      <span>Low / out-of-stock SKUs</span><span className="font-bold">{kpis.lowStockSkus}</span>
                    </button>
                  </div>
                  <p className="mt-2.5 text-[10px] text-zinc-400">Generated locally from stored demo dates. No external notifications are sent.</p>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page body */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {canViewCurrent ? (
            children
          ) : (
            <div className="mx-auto mt-12 max-w-md rounded-xl border border-zinc-200 bg-white p-6 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-red-600" />
              <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">Access Restricted for Demo Role</h2>
              <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                Your current demo role (<strong>{roleDef.shortLabel}</strong>) does not have view access to <strong>{currentNav?.label}</strong>.
                Switch roles using the header dropdown (demo roles — not secure authentication).
              </p>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="mt-4 inline-flex rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
              >
                Return to Dashboard
              </button>
            </div>
          )}
        </main>

        <footer className="no-print border-t border-zinc-200 bg-white px-6 py-2.5 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 flex flex-wrap items-center justify-between gap-2">
          <span>LEO FireSafe · Utility &amp; Facility Management Demo (Local Persistence Only)</span>
          <span>Powered by <a href="https://www.legendaryone.in" target="_blank" rel="noreferrer" className="font-medium text-red-600 hover:underline">Legendary One</a> · {db.settings.tagline}</span>
        </footer>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
