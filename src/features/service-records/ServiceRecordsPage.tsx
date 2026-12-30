import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Table2,
  Kanban,
  Search,
  Download,
  Wrench,
  Eye,
  Edit3,
  CheckCircle2,
  FileCheck2,
  ReceiptIndianRupee,
} from 'lucide-react';
import { filterByBranch } from '../../domain/calculations';
import { hasPermission } from '../../domain/permissions';
import type { ServiceRecord, ServiceRecordStatus } from '../../domain/types';
import { serviceRecordSchema } from '../../domain/validation';
import { useAppStore } from '../../store/useAppStore';
import { cn, exportToCSV, formatDate, nextRefCode, todayISO } from '../../utils/format';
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

const KANBAN_COLUMNS: ServiceRecordStatus[] = ['Scheduled', 'In Progress', 'Pending Review', 'Completed', 'Held'];

export function ServiceRecordsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { db, activeRole, activeBranchId, saveServiceRecord, transitionServiceRecord, pushToast } = useAppStore();

  const canCreate = hasPermission(activeRole, 'service_records', 'create');
  const canEdit = hasPermission(activeRole, 'service_records', 'edit');
  const canApprove = hasPermission(activeRole, 'service_records', 'approve');
  const canExport = hasPermission(activeRole, 'service_records', 'export');

  const [viewMode, setViewMode] = useState<'table' | 'kanban'>('table');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [detailId, setDetailId] = useState<string | null>(searchParams.get('id'));
  const [modalOpen, setModalOpen] = useState(searchParams.get('new') === '1');
  const [editing, setEditing] = useState<ServiceRecord | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const presetAssetId = searchParams.get('assetId') || '';
  const presetContractId = searchParams.get('contractId') || '';

  const [form, setForm] = useState({
    workOrderCode: nextRefCode(db.settings.numberPrefixes.workOrder || 'WO', db.serviceRecords.map((s) => s.workOrderCode)),
    assetId: presetAssetId || db.equipment[0]?.id || '',
    contractId: presetContractId,
    visitDate: todayISO(),
    technician: 'Karthik V. (Tech)',
    serviceCategory: db.settings.serviceCategories[0] || 'Routine Recorded Visit',
    recordedResult: 'Visit logged',
    quantityNote: '',
    nextDueDate: todayISO(),
    status: 'Scheduled' as ServiceRecordStatus,
    notes: '',
  });

  const assetMap = useMemo(() => new Map(db.equipment.map((a) => [a.id, a])), [db.equipment]);
  const siteMap = useMemo(() => new Map(db.sites.map((s) => [s.id, s])), [db.sites]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return filterByBranch(db.serviceRecords, activeBranchId)
      .filter((s) => !s.archived)
      .filter((s) => (statusFilter === 'All' ? true : s.status === statusFilter))
      .filter((s) => {
        if (!q) return true;
        const asset = assetMap.get(s.assetId);
        return (
          s.workOrderCode.toLowerCase().includes(q) ||
          s.technician.toLowerCase().includes(q) ||
          s.serviceCategory.toLowerCase().includes(q) ||
          (asset?.assetCode.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  }, [db.serviceRecords, activeBranchId, statusFilter, query, assetMap]);

  const detailRecord = db.serviceRecords.find((s) => s.id === detailId) || null;

  const openNew = () => {
    setEditing(null);
    setErrors({});
    setForm({
      workOrderCode: nextRefCode(db.settings.numberPrefixes.workOrder || 'WO', db.serviceRecords.map((s) => s.workOrderCode)),
      assetId: presetAssetId || db.equipment[0]?.id || '',
      contractId: presetContractId,
      visitDate: todayISO(),
      technician: 'Karthik V. (Tech)',
      serviceCategory: db.settings.serviceCategories[0] || 'Routine Recorded Visit',
      recordedResult: '',
      quantityNote: '',
      nextDueDate: todayISO(),
      status: 'Scheduled',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (sr: ServiceRecord) => {
    setEditing(sr);
    setErrors({});
    setForm({
      workOrderCode: sr.workOrderCode,
      assetId: sr.assetId,
      contractId: sr.contractId || '',
      visitDate: sr.visitDate,
      technician: sr.technician,
      serviceCategory: sr.serviceCategory,
      recordedResult: sr.recordedResult,
      quantityNote: sr.quantityNote,
      nextDueDate: sr.nextDueDate,
      status: sr.status,
      notes: sr.notes,
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = serviceRecordSchema.safeParse(form);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) errs[String(issue.path[0] || 'form')] = issue.message;
      setErrors(errs);
      return;
    }
    const asset = assetMap.get(parsed.data.assetId);
    if (!asset) {
      setErrors({ assetId: 'Select a valid asset.' });
      return;
    }
    const res = saveServiceRecord({
      id: editing?.id,
      ...parsed.data,
      branchId: asset.branchId,
      customerId: asset.customerId,
      siteId: asset.siteId,
      contractId: form.contractId || undefined,
      quantityNote: form.quantityNote,
      status: form.status,
      notes: form.notes,
    });
    if (!res.ok) {
      setErrors({ workOrderCode: res.error || 'Failed to save.' });
      return;
    }
    setModalOpen(false);
  };

  const handleExport = () => {
    const rows = filtered.map((s) => ({
      'Work Order': s.workOrderCode,
      Asset: assetMap.get(s.assetId)?.assetCode || '',
      Site: siteMap.get(s.siteId)?.name || '',
      'Visit Date': s.visitDate,
      Technician: s.technician,
      Category: s.serviceCategory,
      Result: s.recordedResult,
      'Quantity Note': s.quantityNote,
      'Next Due': s.nextDueDate,
      Status: s.status,
    }));
    exportToCSV('leo-firesafe-service-records.csv', rows);
    pushToast({ type: 'success', title: `Exported ${rows.length} service records` });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Service & Refill Records"
        description="Record-only service chronology and quantity entries. Completing a record updates the linked asset's due date locally. No physical refilling or repair instructions."
        actions={
          <>
            <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800">
              <button type="button" onClick={() => setViewMode('table')} className={cn('inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer', viewMode === 'table' ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-600 dark:text-zinc-400')}>
                <Table2 className="h-3.5 w-3.5" /> Table
              </button>
              <button type="button" onClick={() => setViewMode('kanban')} className={cn('inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer', viewMode === 'kanban' ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-600 dark:text-zinc-400')}>
                <Kanban className="h-3.5 w-3.5" /> Stage Board
              </button>
            </div>
            {canExport && <Button variant="outline" size="sm" onClick={handleExport}><Download className="h-3.5 w-3.5" /> CSV</Button>}
            {canCreate && <Button size="sm" onClick={openNew}><Plus className="h-3.5 w-3.5" /> Log Visit</Button>}
          </>
        }
      />

      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search work order, asset ID, technician…" className="pl-8 h-8 text-xs" />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 w-auto text-xs">
            <option value="All">All Statuses</option>
            {KANBAN_COLUMNS.map((st) => <option key={st} value={st}>{st}</option>)}
            <option value="Cancelled">Cancelled</option>
          </Select>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState icon={<Wrench className="h-5 w-5" />} title="No service records match" description="Log a new visit or clear your filters." />
      ) : viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {KANBAN_COLUMNS.map((col) => {
            const items = filtered.filter((s) => s.status === col);
            return (
              <div key={col} className="rounded-xl border border-zinc-200 bg-zinc-100/70 p-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">{col}</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">{items.length}</span>
                </div>
                <div className="space-y-2">
                  {items.map((sr) => (
                    <Card key={sr.id} className="p-3 cursor-pointer hover:border-red-300" onClick={() => setDetailId(sr.id)}>
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-red-600">{sr.workOrderCode}</span>
                        <span className="text-[10px] text-zinc-400">{formatDate(sr.visitDate)}</span>
                      </div>
                      <p className="mt-1 text-xs font-medium text-zinc-900 dark:text-zinc-100">{assetMap.get(sr.assetId)?.assetCode || '—'}</p>
                      <p className="truncate text-[11px] text-zinc-500">{sr.serviceCategory}</p>
                      <p className="mt-1.5 text-[10px] text-zinc-400">{sr.technician}</p>
                    </Card>
                  ))}
                  {items.length === 0 && <div className="rounded-lg border border-dashed border-zinc-300 py-6 text-center text-[11px] text-zinc-400 dark:border-zinc-700">Empty</div>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60">
                <tr>
                  <th className="px-4 py-2.5">Work Order</th>
                  <th className="px-4 py-2.5">Asset / Site</th>
                  <th className="px-4 py-2.5">Visit Date</th>
                  <th className="px-4 py-2.5">Technician</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Recorded Result</th>
                  <th className="px-4 py-2.5">Next Due</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filtered.map((sr) => (
                  <tr key={sr.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="px-4 py-2.5">
                      <button type="button" onClick={() => setDetailId(sr.id)} className="font-mono font-bold text-red-600 hover:underline dark:text-red-400 cursor-pointer">
                        {sr.workOrderCode}
                      </button>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">{assetMap.get(sr.assetId)?.assetCode || '—'}</div>
                      <div className="text-[11px] text-zinc-500">{siteMap.get(sr.siteId)?.name || '—'}</div>
                    </td>
                    <td className="px-4 py-2.5">{formatDate(sr.visitDate)}</td>
                    <td className="px-4 py-2.5 text-zinc-700 dark:text-zinc-300">{sr.technician}</td>
                    <td className="px-4 py-2.5">{sr.serviceCategory}</td>
                    <td className="max-w-[200px] truncate px-4 py-2.5 text-zinc-600 dark:text-zinc-400">{sr.recordedResult}</td>
                    <td className="px-4 py-2.5">{formatDate(sr.nextDueDate)}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={sr.status} /></td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => setDetailId(sr.id)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 cursor-pointer" title="View"><Eye className="h-3.5 w-3.5" /></button>
                        {canEdit && <button type="button" onClick={() => openEdit(sr)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 cursor-pointer" title="Edit"><Edit3 className="h-3.5 w-3.5" /></button>}
                        {canApprove && sr.status !== 'Completed' && (
                          <button type="button" onClick={() => transitionServiceRecord(sr.id, 'Completed', 'Marked completed')} className="rounded p-1 text-emerald-600 hover:bg-emerald-50 cursor-pointer" title="Mark Completed">
                            <CheckCircle2 className="h-3.5 w-3.5" />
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

      {/* Detail Drawer */}
      <Drawer
        open={Boolean(detailRecord)}
        onClose={() => setDetailId(null)}
        title={detailRecord ? `${detailRecord.workOrderCode} — ${detailRecord.serviceCategory}` : ''}
        subtitle={detailRecord ? `Asset ${assetMap.get(detailRecord.assetId)?.assetCode || ''} · ${detailRecord.technician}` : ''}
        footer={
          detailRecord && (
            <>
              <Button variant="outline" size="sm" onClick={() => navigate(`/inspections?assetId=${detailRecord.assetId}&new=1`)}>
                <FileCheck2 className="h-3.5 w-3.5" /> Inspection Doc
              </Button>
              <Button variant="outline" size="sm" onClick={() => navigate(`/billing?visitRef=${detailRecord.workOrderCode}&new=1`)}>
                <ReceiptIndianRupee className="h-3.5 w-3.5" /> Prepare Invoice
              </Button>
              {canApprove && detailRecord.status !== 'Completed' && (
                <Button size="sm" onClick={() => { transitionServiceRecord(detailRecord.id, 'Completed'); setDetailId(null); }}>
                  Mark Completed
                </Button>
              )}
            </>
          )
        }
      >
        {detailRecord && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <StatusBadge status={detailRecord.status} />
              <div className="flex gap-1.5">
                {canApprove && (['In Progress', 'Pending Review', 'Held'] as ServiceRecordStatus[]).map((st) => (
                  detailRecord.status !== st && (
                    <Button key={st} variant="outline" size="sm" onClick={() => transitionServiceRecord(detailRecord.id, st)}>
                      → {st}
                    </Button>
                  )
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950/40">
              <div><div className="text-[10px] text-zinc-500">Asset</div><div className="font-mono font-bold">{assetMap.get(detailRecord.assetId)?.assetCode}</div></div>
              <div><div className="text-[10px] text-zinc-500">Visit Date</div><div className="font-semibold">{formatDate(detailRecord.visitDate)}</div></div>
              <div><div className="text-[10px] text-zinc-500">Next Due Date</div><div className="font-semibold text-red-600">{formatDate(detailRecord.nextDueDate)}</div></div>
              <div><div className="text-[10px] text-zinc-500">Quantity Note</div><div className="font-semibold">{detailRecord.quantityNote || '—'}</div></div>
            </div>
            <div>
              <h4 className="mb-1 font-semibold">Manually Recorded Result</h4>
              <p className="rounded-lg border border-zinc-200 p-2.5 dark:border-zinc-800">{detailRecord.recordedResult}</p>
            </div>
            <div>
              <h4 className="mb-1 font-semibold">Notes</h4>
              <p className="whitespace-pre-wrap rounded-lg border border-zinc-200 p-2.5 text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">{detailRecord.notes || 'No additional notes.'}</p>
            </div>
          </div>
        )}
      </Drawer>

      {/* Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Work Order ${editing.workOrderCode}` : 'Log Service / Refill Record'}
        subtitle="Record-only entry. No physical equipment handling instructions."
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="service-form">Save Record</Button>
          </>
        }
      >
        <form id="service-form" onSubmit={handleSave} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Work Order Code" required error={errors.workOrderCode}>
            <Input value={form.workOrderCode} onChange={(e) => setForm((p) => ({ ...p, workOrderCode: e.target.value }))} />
          </Field>
          <Field label="Asset" required error={errors.assetId}>
            <Select value={form.assetId} onChange={(e) => setForm((p) => ({ ...p, assetId: e.target.value }))}>
              <option value="">Select asset…</option>
              {db.equipment.filter((a) => !a.archived).map((a) => (
                <option key={a.id} value={a.id}>{a.assetCode} — {a.equipmentTypeLabel}</option>
              ))}
            </Select>
          </Field>
          <Field label="Visit Date" required error={errors.visitDate}>
            <Input type="date" value={form.visitDate} onChange={(e) => setForm((p) => ({ ...p, visitDate: e.target.value }))} />
          </Field>
          <Field label="Next Due Date" required error={errors.nextDueDate}>
            <Input type="date" value={form.nextDueDate} onChange={(e) => setForm((p) => ({ ...p, nextDueDate: e.target.value }))} />
          </Field>
          <Field label="Technician (Demo Label)" required error={errors.technician}>
            <Input value={form.technician} onChange={(e) => setForm((p) => ({ ...p, technician: e.target.value }))} />
          </Field>
          <Field label="Service Category" required error={errors.serviceCategory}>
            <Select value={form.serviceCategory} onChange={(e) => setForm((p) => ({ ...p, serviceCategory: e.target.value }))}>
              {db.settings.serviceCategories.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
          <Field label="Manually Recorded Result" required error={errors.recordedResult}>
            <Input value={form.recordedResult} onChange={(e) => setForm((p) => ({ ...p, recordedResult: e.target.value }))} placeholder="e.g., Logged complete" />
          </Field>
          <Field label="Quantity Note (record-only)">
            <Input value={form.quantityNote} onChange={(e) => setForm((p) => ({ ...p, quantityNote: e.target.value }))} placeholder="e.g., 6 kg record entry" />
          </Field>
          <Field label="Status">
            <Select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as ServiceRecordStatus }))}>
              {KANBAN_COLUMNS.map((st) => <option key={st} value={st}>{st}</option>)}
              <option value="Cancelled">Cancelled</option>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Notes">
              <Textarea rows={2} value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} />
            </Field>
          </div>
        </form>
      </Modal>
    </div>
  );
}
