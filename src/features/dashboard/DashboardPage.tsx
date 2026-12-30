import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  Package,
  Plus,
  Wrench,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  Bot,
  ReceiptIndianRupee,
  ShieldAlert,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie,
} from 'recharts';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import {
  computeDashboardKPIs,
  filterByBranch,
  getEquipmentDueBucket,
} from '../../domain/calculations';
import { useAppStore } from '../../store/useAppStore';
import { cn, formatDate, formatDateTime, formatINR } from '../../utils/format';
import { Button, Card, PageHeader, StatusBadge } from '../../components/ui/primitives';

const STATUS_COLORS: Record<string, string> = {
  Active: '#16a34a',
  'Due Soon': '#d97706',
  Overdue: '#c81e1e',
  'In Service': '#2563eb',
  Held: '#71717a',
  Retired: '#a1a1aa',
};

export function DashboardPage() {
  const navigate = useNavigate();
  const { db, activeBranchId } = useAppStore();
  const [calendarMonth, setCalendarMonth] = useState(new Date());

  const kpis = useMemo(() => computeDashboardKPIs(db, activeBranchId), [db, activeBranchId]);

  const equipment = useMemo(
    () => filterByBranch(db.equipment, activeBranchId).filter((e) => !e.archived),
    [db.equipment, activeBranchId]
  );
  const services = useMemo(
    () => filterByBranch(db.serviceRecords, activeBranchId).filter((s) => !s.archived),
    [db.serviceRecords, activeBranchId]
  );
  const inspections = useMemo(
    () => filterByBranch(db.inspections, activeBranchId).filter((i) => !i.archived),
    [db.inspections, activeBranchId]
  );
  const logs = useMemo(
    () => filterByBranch(db.auditLogs, activeBranchId).slice(0, 7),
    [db.auditLogs, activeBranchId]
  );

  const equipmentByStatus = useMemo(() => {
    const map: Record<string, number> = {};
    for (const eq of equipment) {
      map[eq.status] = (map[eq.status] || 0) + 1;
    }
    return Object.entries(map).map(([name, value]) => ({
      name,
      value,
      color: STATUS_COLORS[name] || '#52525b',
    }));
  }, [equipment]);

  const serviceByStatus = useMemo(() => {
    const order = ['Scheduled', 'In Progress', 'Pending Review', 'Completed', 'Held', 'Cancelled'];
    const map: Record<string, number> = {};
    for (const sr of services) {
      map[sr.status] = (map[sr.status] || 0) + 1;
    }
    return order
      .filter((k) => (map[k] || 0) > 0)
      .map((name) => ({ name, count: map[name] || 0 }));
  }, [services]);

  const dueQueue = useMemo(() => {
    return [...equipment]
      .filter((e) => getEquipmentDueBucket(e, db.settings.dueSoonDays) !== 'scheduled')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 6);
  }, [equipment, db.settings.dueSoonDays]);

  const siteMap = useMemo(() => new Map(db.sites.map((s) => [s.id, s.name])), [db.sites]);
  const customerMap = useMemo(() => new Map(db.customers.map((c) => [c.id, c.name])), [db.customers]);

  // Calendar events map
  const calendarDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(calendarMonth));
    const end = endOfWeek(endOfMonth(calendarMonth));
    return eachDayOfInterval({ start, end });
  }, [calendarMonth]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, { due: number; overdue: number; visits: number }> = {};
    for (const eq of equipment) {
      if (!eq.dueDate) continue;
      if (!map[eq.dueDate]) map[eq.dueDate] = { due: 0, overdue: 0, visits: 0 };
      if (getEquipmentDueBucket(eq, db.settings.dueSoonDays) === 'overdue') {
        map[eq.dueDate].overdue += 1;
      } else {
        map[eq.dueDate].due += 1;
      }
    }
    for (const sr of services) {
      if (!sr.visitDate) continue;
      if (!map[sr.visitDate]) map[sr.visitDate] = { due: 0, overdue: 0, visits: 0 };
      map[sr.visitDate].visits += 1;
    }
    return map;
  }, [equipment, services, db.settings.dueSoonDays]);

  const kpiCards = [
    {
      label: 'Equipment Due',
      value: kpis.equipmentDue,
      sub: `${kpis.equipmentOverdue} overdue of ${kpis.equipmentTotal} active`,
      icon: AlertTriangle,
      accent: kpis.equipmentOverdue > 0 ? 'text-red-600 bg-red-50 dark:bg-red-950/50' : 'text-amber-600 bg-amber-50 dark:bg-amber-950/50',
      to: '/sites-equipment?filter=due',
    },
    {
      label: 'Service Tickets',
      value: kpis.serviceTicketsOpen,
      sub: `${services.length} total recorded visits`,
      icon: Wrench,
      accent: 'text-blue-600 bg-blue-50 dark:bg-blue-950/50',
      to: '/service-records',
    },
    {
      label: 'Refill Records',
      value: kpis.refillRecordsTotal,
      sub: 'Record-only log entries',
      icon: CheckCircle2,
      accent: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50',
      to: '/service-records?category=refill',
    },
    {
      label: 'Asset Stock',
      value: kpis.assetStockAvailable,
      sub: `${kpis.lowStockSkus} low/out-of-stock SKUs`,
      icon: Package,
      accent: 'text-zinc-700 bg-zinc-100 dark:bg-zinc-800 dark:text-zinc-200',
      to: '/inventory',
    },
    {
      label: 'Document Reviews',
      value: kpis.documentReviewsPending,
      sub: `${inspections.length} total demo docs`,
      icon: FileCheck2,
      accent: 'text-amber-600 bg-amber-50 dark:bg-amber-950/50',
      to: '/inspections',
    },
    {
      label: 'Renewals',
      value: kpis.renewalsUpcoming,
      sub: `${formatINR(kpis.outstandingAmount)} open invoices`,
      icon: CalendarClock,
      accent: 'text-red-600 bg-red-50 dark:bg-red-950/50',
      to: '/contracts',
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Operations Dashboard"
        description="Live administrative metrics derived from locally stored demo records. Equipment status is demo-only and never implies safety clearance."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate('/assistant')}>
              <Bot className="h-3.5 w-3.5" /> Local Assistant
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate('/service-records?new=1')}>
              <Wrench className="h-3.5 w-3.5" /> Log Visit
            </Button>
            <Button size="sm" onClick={() => navigate('/sites-equipment?new=1')}>
              <Plus className="h-3.5 w-3.5" /> Register Asset
            </Button>
          </>
        }
      />

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => navigate(kpi.to)}
              className="group flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-4 text-left shadow-xs transition-all hover:border-red-300 hover:shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-red-900 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{kpi.label}</span>
                <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg', kpi.accent)}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className="mt-2.5 flex items-baseline justify-between">
                <span className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">{kpi.value}</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-red-600" />
              </div>
              <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">{kpi.sub}</p>
            </button>
          );
        })}
      </div>

      {/* Primary Operational Row: Equipment Grid + Service-Due Calendar */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Equipment Grid */}
        <Card className="p-4 xl:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Equipment Status Grid</h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Priority administrative view across active registered assets</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('/sites-equipment')}>
              View all ({equipment.length})
            </Button>
          </div>

          {equipment.length === 0 ? (
            <p className="py-10 text-center text-xs text-zinc-500">No equipment records for the selected branch.</p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {equipment.slice(0, 9).map((asset) => {
                const bucket = getEquipmentDueBucket(asset, db.settings.dueSoonDays);
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => navigate(`/sites-equipment?asset=${asset.id}`)}
                    className={cn(
                      'flex flex-col rounded-lg border p-3 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/60 cursor-pointer',
                      bucket === 'overdue'
                        ? 'border-red-300 bg-red-50/40 dark:border-red-900/70 dark:bg-red-950/20'
                        : bucket === 'due_soon'
                          ? 'border-amber-200 bg-amber-50/30 dark:border-amber-900/50 dark:bg-amber-950/15'
                          : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">{asset.assetCode}</span>
                      <StatusBadge status={asset.status} />
                    </div>
                    <p className="mt-1.5 truncate text-xs font-medium text-zinc-800 dark:text-zinc-200">{asset.equipmentTypeLabel}</p>
                    <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">{siteMap.get(asset.siteId) || '—'}</p>
                    <div className="mt-2 flex items-center justify-between border-t border-zinc-200/70 pt-1.5 text-[10px] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                      <span>{asset.capacityValue} {asset.capacityUnit}</span>
                      <span className={cn(bucket === 'overdue' && 'font-semibold text-red-600 dark:text-red-400')}>
                        Due {formatDate(asset.dueDate)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* Service-Due Calendar */}
        <Card className="p-4 xl:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Service-Due Calendar</h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Manual due dates &amp; scheduled visits</p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCalendarMonth((m) => subMonths(m, 1))}
                className="rounded-md p-1 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[100px] text-center text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {format(calendarMonth, 'MMM yyyy')}
              </span>
              <button
                type="button"
                onClick={() => setCalendarMonth((m) => addMonths(m, 1))}
                className="rounded-md p-1 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase text-zinc-400">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((day) => {
              const key = format(day, 'yyyy-MM-dd');
              const ev = eventsByDate[key];
              const inMonth = isSameMonth(day, calendarMonth);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => ev && navigate('/contracts')}
                  className={cn(
                    'flex h-11 flex-col items-center justify-between rounded-lg border p-1 text-[11px] transition-colors',
                    inMonth
                      ? 'border-zinc-100 bg-zinc-50/70 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-100'
                      : 'border-transparent bg-transparent text-zinc-300 dark:text-zinc-700',
                    isToday(day) && 'ring-2 ring-red-500/60',
                    ev && 'cursor-pointer hover:border-red-300'
                  )}
                  title={ev ? `Overdue: ${ev.overdue}, Due: ${ev.due}, Visits: ${ev.visits}` : key}
                >
                  <span className="font-medium leading-none">{format(day, 'd')}</span>
                  {ev && (
                    <div className="flex items-center gap-0.5">
                      {ev.overdue > 0 && <span className="h-1.5 w-1.5 rounded-full bg-red-600" />}
                      {ev.due > 0 && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />}
                      {ev.visits > 0 && <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-600" /> Overdue</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500" /> Due date</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-blue-600" /> Visit</span>
            </div>
            <button type="button" onClick={() => navigate('/contracts')} className="font-medium text-red-600 hover:underline cursor-pointer">
              Full schedule →
            </button>
          </div>
        </Card>
      </div>

      {/* Analytics Charts Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Equipment Status Distribution</h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Denominator: {equipment.length} active non-archived assets</p>
            </div>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={equipmentByStatus} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={3}>
                  {equipmentByStatus.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap justify-center gap-3 text-[11px]">
            {equipmentByStatus.map((e) => (
              <span key={e.name} className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: e.color }} />
                {e.name}: <strong>{e.value}</strong>
              </span>
            ))}
          </div>
        </Card>

        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Service &amp; Refill Workflow Stages</h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Derived from {services.length} recorded work orders</p>
            </div>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={serviceByStatus} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#c81e1e" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Due Queue + Recent Activity */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-red-600" />
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Actionable Due &amp; Exception Queue</h2>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('/sites-equipment?filter=due')}>Open queue</Button>
          </div>
          {dueQueue.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-500">No overdue or due-soon assets in the selected branch.</p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {dueQueue.map((eq) => (
                <div key={eq.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">{eq.assetCode}</span>
                      <StatusBadge status={eq.status} />
                    </div>
                    <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      {customerMap.get(eq.customerId)} · {siteMap.get(eq.siteId)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-semibold text-red-600 dark:text-red-400">{formatDate(eq.dueDate)}</div>
                    <button
                      type="button"
                      onClick={() => navigate(`/service-records?assetId=${eq.id}&new=1`)}
                      className="text-[11px] font-medium text-zinc-600 hover:text-red-600 dark:text-zinc-400 cursor-pointer"
                    >
                      Schedule visit →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Recent Local Activity</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              <ReceiptIndianRupee className="h-3 w-3" /> Collected: {formatINR(kpis.collectedAmount)}
            </span>
          </div>
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {logs.map((log) => (
              <div key={log.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">{log.action}</span>
                    <span className="font-mono text-[11px] text-red-600 dark:text-red-400">{log.entityRef}</span>
                  </div>
                  <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">{log.details}</p>
                </div>
                <div className="shrink-0 text-right text-[10px] text-zinc-400">
                  <div>{formatDateTime(log.timestamp)}</div>
                  <div>{log.actorName}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
