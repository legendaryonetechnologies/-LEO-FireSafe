import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  CalendarClock,
  Table2,
  CalendarDays,
  Search,
  Download,
  Eye,
  Edit3,
  Archive,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Wrench,
} from 'lucide-react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { filterByBranch } from '../../domain/calculations';
import { hasPermission } from '../../domain/permissions';
import type { ContractStatus, ServiceContract } from '../../domain/types';
import { contractSchema } from '../../domain/validation';
import { useAppStore } from '../../store/useAppStore';
import {
  cn,
  exportToCSV,
  formatDate,
  formatINR,
  nextRefCode,
  todayISO,
} from '../../utils/format';
import {
  Button,
  Card,
  Drawer,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Textarea,
} from '../../components/ui/primitives';

export function ContractsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { db, activeRole, activeBranchId, saveContract, archiveContract, pushToast } = useAppStore();

  const canCreate = hasPermission(activeRole, 'contracts', 'create');
  const canEdit = hasPermission(activeRole, 'contracts', 'edit');
  const canArchive = hasPermission(activeRole, 'contracts', 'archive');
  const canExport = hasPermission(activeRole, 'contracts', 'export');

  const [viewMode, setViewMode] = useState<'table' | 'calendar'>('table');
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [detailId, setDetailId] = useState<string | null>(searchParams.get('id'));
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceContract | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [form, setForm] = useState({
    agreementCode: '',
    siteId: '',
    serviceFrequency: 'Quarterly' as ServiceContract['serviceFrequency'],
    includedAssetIds: [] as string[],
    fee: 25000,
    startDate: todayISO(),
    endDate: todayISO(),
    renewalDate: todayISO(),
    coordinator: 'Priya Dharshini S.',
    scopeNote: '',
    status: 'Active' as ContractStatus,
  });

  const siteMap = useMemo(() => new Map(db.sites.map((s) => [s.id, s])), [db.sites]);
  const customerMap = useMemo(() => new Map(db.customers.map((c) => [c.id, c])), [db.customers]);
  const assetMap = useMemo(() => new Map(db.equipment.map((a) => [a.id, a])), [db.equipment]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return filterByBranch(db.contracts, activeBranchId)
      .filter((c) => !c.archived)
      .filter((c) => (statusFilter === 'All' ? true : c.status === statusFilter))
      .filter((c) => {
        if (!q) return true;
        const siteName = siteMap.get(c.siteId)?.name.toLowerCase() ?? '';
        const custName = customerMap.get(c.customerId)?.name.toLowerCase() ?? '';
        return c.agreementCode.toLowerCase().includes(q) || siteName.includes(q) || custName.includes(q) || c.coordinator.toLowerCase().includes(q);
      })
      .sort((a, b) => a.renewalDate.localeCompare(b.renewalDate));
  }, [db.contracts, activeBranchId, statusFilter, query, siteMap, customerMap]);

  const calendarDays = useMemo(() => {
    return eachDayOfInterval({
      start: startOfWeek(startOfMonth(calendarMonth)),
      end: endOfWeek(endOfMonth(calendarMonth)),
    });
  }, [calendarMonth]);

  const calendarEvents = useMemo(() => {
    const map: Record<string, { label: string; type: 'renewal' | 'visit' | 'due'; id: string }[]> = {};
    const push = (date: string, item: { label: string; type: 'renewal' | 'visit' | 'due'; id: string }) => {
      if (!date) return;
      if (!map[date]) map[date] = [];
      map[date].push(item);
    };
    for (const c of filtered) {
      push(c.renewalDate, { label: `${c.agreementCode} Renewal`, type: 'renewal', id: c.id });
    }
    for (const sr of filterByBranch(db.serviceRecords, activeBranchId).filter((s) => !s.archived)) {
      push(sr.visitDate, { label: `${sr.workOrderCode} Visit`, type: 'visit', id: sr.id });
    }
    for (const eq of filterByBranch(db.equipment, activeBranchId).filter((e) => !e.archived)) {
      push(eq.dueDate, { label: `${eq.assetCode} Due`, type: 'due', id: eq.id });
    }
    return map;
  }, [filtered, db.serviceRecords, db.equipment, activeBranchId]);

  const detailContract = db.contracts.find((c) => c.id === detailId) || null;

  const openNew = () => {
    setEditing(null);
    setErrors({});
    const site = db.sites[0];
    setForm({
      agreementCode: nextRefCode(db.settings.numberPrefixes.contract || 'AMC', db.contracts.map((c) => c.agreementCode)),
      siteId: site?.id || '',
      serviceFrequency: 'Quarterly',
      includedAssetIds: site ? db.equipment.filter((e) => e.siteId === site.id && !e.archived).map((e) => e.id) : [],
      fee: 25000,
      startDate: todayISO(),
      endDate: todayISO(),
      renewalDate: todayISO(),
      coordinator: 'Priya Dharshini S.',
      scopeNote: '',
      status: 'Active',
    });
    setModalOpen(true);
  };

  const openEdit = (c: ServiceContract) => {
    setEditing(c);
    setErrors({});
    setForm({
      agreementCode: c.agreementCode,
      siteId: c.siteId,
      serviceFrequency: c.serviceFrequency,
      includedAssetIds: c.includedAssetIds,
      fee: c.fee,
      startDate: c.startDate,
      endDate: c.endDate,
      renewalDate: c.renewalDate,
      coordinator: c.coordinator,
      scopeNote: c.scopeNote,
      status: c.status,
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = contractSchema.safeParse(form);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) errs[String(issue.path[0] || 'form')] = issue.message;
      setErrors(errs);
      return;
    }
    const site = siteMap.get(form.siteId);
    if (!site) {
      setErrors({ siteId: 'Select a valid site.' });
      return;
    }
    const res = saveContract({
      id: editing?.id,
      agreementCode: parsed.data.agreementCode,
      siteId: site.id,
      customerId: site.customerId,
      branchId: site.branchId,
      serviceFrequency: parsed.data.serviceFrequency,
      includedAssetIds: form.includedAssetIds,
      fee: parsed.data.fee,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
      renewalDate: parsed.data.renewalDate,
      coordinator: parsed.data.coordinator,
      scopeNote: form.scopeNote,
      status: form.status,
    });
    if (!res.ok) {
      setErrors({ agreementCode: res.error || 'Could not save contract.' });
      return;
    }
    setModalOpen(false);
  };

  const siteAssets = useMemo(
    () => db.equipment.filter((e) => e.siteId === form.siteId && !e.archived),
    [db.equipment, form.siteId]
  );

  const handleExport = () => {
    const rows = filtered.map((c) => ({
      'Agreement ID': c.agreementCode,
      Customer: customerMap.get(c.customerId)?.name || '',
      Site: siteMap.get(c.siteId)?.name || '',
      Frequency: c.serviceFrequency,
      'Included Assets': c.includedAssetIds.length,
      Fee: c.fee,
      Start: c.startDate,
      End: c.endDate,
      Renewal: c.renewalDate,
      Coordinator: c.coordinator,
      Status: c.status,
    }));
    exportToCSV('leo-firesafe-contracts.csv', rows);
    pushToast({ type: 'success', title: `Exported ${rows.length} contracts` });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Service Contracts & Schedules"
        description="Configured visit frequencies, renewal reminders and contract scope. No advice on statutory service intervals."
        actions={
          <>
            <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800">
              <button type="button" onClick={() => setViewMode('table')} className={cn('inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer', viewMode === 'table' ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-600 dark:text-zinc-400')}>
                <Table2 className="h-3.5 w-3.5" /> Table
              </button>
              <button type="button" onClick={() => setViewMode('calendar')} className={cn('inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer', viewMode === 'calendar' ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-600 dark:text-zinc-400')}>
                <CalendarDays className="h-3.5 w-3.5" /> Due Calendar
              </button>
            </div>
            {canExport && (
              <Button variant="outline" size="sm" onClick={handleExport}>
                <Download className="h-3.5 w-3.5" /> CSV
              </Button>
            )}
            {canCreate && (
              <Button size="sm" onClick={openNew}>
                <Plus className="h-3.5 w-3.5" /> New Contract
              </Button>
            )}
          </>
        }
      />

      {viewMode === 'table' && (
        <>
          <Card className="p-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search Agreement ID, site, coordinator…" className="pl-8 h-8 text-xs" />
              </div>
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 w-auto text-xs">
                <option value="All">All Statuses</option>
                <option value="Draft">Draft</option>
                <option value="Active">Active</option>
                <option value="Renewal Due">Renewal Due</option>
                <option value="Expired">Expired</option>
                <option value="Cancelled">Cancelled</option>
              </Select>
            </div>
          </Card>

          {filtered.length === 0 ? (
            <EmptyState icon={<CalendarClock className="h-5 w-5" />} title="No contracts found" description="Create a service contract to track renewal dates and included assets." />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60">
                    <tr>
                      <th className="px-4 py-2.5">Agreement ID</th>
                      <th className="px-4 py-2.5">Site / Customer</th>
                      <th className="px-4 py-2.5">Frequency</th>
                      <th className="px-4 py-2.5">Assets</th>
                      <th className="px-4 py-2.5">Fee (INR)</th>
                      <th className="px-4 py-2.5">Period</th>
                      <th className="px-4 py-2.5">Renewal</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {filtered.map((c) => (
                      <tr key={c.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="px-4 py-2.5">
                          <button type="button" onClick={() => setDetailId(c.id)} className="font-mono font-bold text-red-600 hover:underline dark:text-red-400 cursor-pointer">
                            {c.agreementCode}
                          </button>
                          <div className="text-[10px] text-zinc-400">{c.coordinator}</div>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-zinc-900 dark:text-zinc-100">{siteMap.get(c.siteId)?.name || '—'}</div>
                          <div className="text-[11px] text-zinc-500">{customerMap.get(c.customerId)?.name || '—'}</div>
                        </td>
                        <td className="px-4 py-2.5">{c.serviceFrequency}</td>
                        <td className="px-4 py-2.5">{c.includedAssetIds.length} asset(s)</td>
                        <td className="px-4 py-2.5 font-semibold">{formatINR(c.fee, db.settings.currencySymbol)}</td>
                        <td className="px-4 py-2.5 text-[11px] text-zinc-500">{formatDate(c.startDate)} – {formatDate(c.endDate)}</td>
                        <td className="px-4 py-2.5 font-medium">{formatDate(c.renewalDate)}</td>
                        <td className="px-4 py-2.5"><StatusBadge status={c.status} /></td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button type="button" onClick={() => setDetailId(c.id)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 cursor-pointer" title="View"><Eye className="h-3.5 w-3.5" /></button>
                            {canEdit && <button type="button" onClick={() => openEdit(c)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 cursor-pointer" title="Edit"><Edit3 className="h-3.5 w-3.5" /></button>}
                            {canArchive && (
                              <button type="button" onClick={() => archiveContract(c.id, !c.archived)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-red-600 cursor-pointer" title="Archive">
                                {c.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {viewMode === 'calendar' && (
        <Card className="p-4">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Combined Service-Due &amp; Renewal Calendar</h2>
              <p className="text-[11px] text-zinc-500">Displays contract renewal dates, asset due dates, and scheduled visits</p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setCalendarMonth((m) => subMonths(m, 1))}><ChevronLeft className="h-4 w-4" /></Button>
              <span className="min-w-[120px] text-center text-sm font-semibold">{format(calendarMonth, 'MMMM yyyy')}</span>
              <Button variant="outline" size="sm" onClick={() => setCalendarMonth((m) => addMonths(m, 1))}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase text-zinc-400 mb-1">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="py-1">{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {calendarDays.map((day) => {
              const key = format(day, 'yyyy-MM-dd');
              const items = calendarEvents[key] || [];
              const inMonth = isSameMonth(day, calendarMonth);
              return (
                <div
                  key={key}
                  className={cn(
                    'min-h-[88px] rounded-lg border p-1.5 text-left',
                    inMonth ? 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950/40' : 'border-transparent bg-zinc-50/50 opacity-40 dark:bg-zinc-900/30'
                  )}
                >
                  <div className="mb-1 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">{format(day, 'd')}</div>
                  <div className="space-y-1">
                    {items.slice(0, 3).map((ev, i) => (
                      <div
                        key={`${ev.id}-${i}`}
                        className={cn(
                          'truncate rounded px-1.5 py-0.5 text-[10px] font-medium',
                          ev.type === 'due' && 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
                          ev.type === 'renewal' && 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
                          ev.type === 'visit' && 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                        )}
                        title={ev.label}
                      >
                        {ev.label}
                      </div>
                    ))}
                    {items.length > 3 && <div className="text-[10px] text-zinc-400">+{items.length - 3} more</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Detail Drawer */}
      <Drawer
        open={Boolean(detailContract)}
        onClose={() => setDetailId(null)}
        title={detailContract ? `${detailContract.agreementCode} — ${detailContract.serviceFrequency}` : ''}
        subtitle={detailContract ? `${siteMap.get(detailContract.siteId)?.name || ''}` : ''}
        footer={
          detailContract && (
            <Button size="sm" onClick={() => navigate(`/service-records?contractId=${detailContract.id}&new=1`)}>
              <Wrench className="h-3.5 w-3.5" /> Schedule Visit
            </Button>
          )
        }
      >
        {detailContract && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <StatusBadge status={detailContract.status} />
              <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100">{formatINR(detailContract.fee, db.settings.currencySymbol)}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950/40">
              <div><div className="text-[10px] text-zinc-500">Customer</div><div className="font-semibold">{customerMap.get(detailContract.customerId)?.name}</div></div>
              <div><div className="text-[10px] text-zinc-500">Coordinator</div><div className="font-semibold">{detailContract.coordinator}</div></div>
              <div><div className="text-[10px] text-zinc-500">Start Date</div><div className="font-semibold">{formatDate(detailContract.startDate)}</div></div>
              <div><div className="text-[10px] text-zinc-500">End Date</div><div className="font-semibold">{formatDate(detailContract.endDate)}</div></div>
              <div><div className="text-[10px] text-zinc-500">Renewal Date</div><div className="font-semibold text-amber-700">{formatDate(detailContract.renewalDate)}</div></div>
              <div><div className="text-[10px] text-zinc-500">Frequency</div><div className="font-semibold">{detailContract.serviceFrequency}</div></div>
            </div>
            <div>
              <h4 className="mb-1 font-semibold">Scope Note</h4>
              <p className="rounded-lg border border-zinc-200 p-2.5 text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">{detailContract.scopeNote || 'No scope note.'}</p>
            </div>
            <div>
              <h4 className="mb-1.5 font-semibold">Included Assets ({detailContract.includedAssetIds.length})</h4>
              <div className="space-y-1.5">
                {detailContract.includedAssetIds.map((aid) => {
                  const a = assetMap.get(aid);
                  return a ? (
                    <div key={aid} className="flex items-center justify-between rounded-lg border border-zinc-200 p-2 dark:border-zinc-800">
                      <div><span className="font-mono font-bold">{a.assetCode}</span> · {a.equipmentTypeLabel}</div>
                      <StatusBadge status={a.status} />
                    </div>
                  ) : null;
                })}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Contract ${editing.agreementCode}` : 'New Service Contract'}
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="contract-form">Save Contract</Button>
          </>
        }
      >
        <form id="contract-form" onSubmit={handleSave} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Agreement ID" required error={errors.agreementCode}>
            <Input value={form.agreementCode} onChange={(e) => setForm((p) => ({ ...p, agreementCode: e.target.value }))} />
          </Field>
          <Field label="Site" required error={errors.siteId}>
            <Select value={form.siteId} onChange={(e) => setForm((p) => ({ ...p, siteId: e.target.value, includedAssetIds: [] }))}>
              <option value="">Select site…</option>
              {db.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Service Frequency (as entered)" required>
            <Select value={form.serviceFrequency} onChange={(e) => setForm((p) => ({ ...p, serviceFrequency: e.target.value as ServiceContract['serviceFrequency'] }))}>
              <option value="Monthly">Monthly</option>
              <option value="Quarterly">Quarterly</option>
              <option value="Half-Yearly">Half-Yearly</option>
              <option value="Annual">Annual</option>
              <option value="Custom">Custom</option>
            </Select>
          </Field>
          <Field label="Contract Fee (INR)" required error={errors.fee}>
            <Input type="number" min="0" value={form.fee} onChange={(e) => setForm((p) => ({ ...p, fee: Number(e.target.value) }))} />
          </Field>
          <Field label="Start Date" required error={errors.startDate}>
            <Input type="date" value={form.startDate} onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))} />
          </Field>
          <Field label="End Date" required error={errors.endDate}>
            <Input type="date" value={form.endDate} onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))} />
          </Field>
          <Field label="Renewal Reminder Date" required error={errors.renewalDate}>
            <Input type="date" value={form.renewalDate} onChange={(e) => setForm((p) => ({ ...p, renewalDate: e.target.value }))} />
          </Field>
          <Field label="Coordinator" required error={errors.coordinator}>
            <Input value={form.coordinator} onChange={(e) => setForm((p) => ({ ...p, coordinator: e.target.value }))} />
          </Field>
          <Field label="Status">
            <Select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as ContractStatus }))}>
              <option value="Draft">Draft</option>
              <option value="Active">Active</option>
              <option value="Renewal Due">Renewal Due</option>
              <option value="Expired">Expired</option>
              <option value="Cancelled">Cancelled</option>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Included Assets">
              <div className="flex flex-wrap gap-2 rounded-lg border border-zinc-200 p-2 dark:border-zinc-700">
                {siteAssets.length === 0 ? (
                  <span className="text-xs text-zinc-500">No assets registered for selected site.</span>
                ) : (
                  siteAssets.map((a) => {
                    const checked = form.includedAssetIds.includes(a.id);
                    return (
                      <label key={a.id} className={cn('inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs cursor-pointer', checked ? 'border-red-500 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300' : 'border-zinc-200 dark:border-zinc-700')}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              includedAssetIds: e.target.checked
                                ? [...p.includedAssetIds, a.id]
                                : p.includedAssetIds.filter((id) => id !== a.id),
                            }))
                          }
                        />
                        <span className="font-mono font-semibold">{a.assetCode}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Scope Note">
              <Textarea rows={2} value={form.scopeNote} onChange={(e) => setForm((p) => ({ ...p, scopeNote: e.target.value }))} />
            </Field>
          </div>
        </form>
      </Modal>
    </div>
  );
}
