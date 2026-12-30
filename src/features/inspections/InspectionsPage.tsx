import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  Printer,
  CheckCircle2,
  XCircle,
  PauseCircle,
  RotateCcw,
  FileCheck2,
  Eye,
  Download,
} from 'lucide-react';
import { filterByBranch } from '../../domain/calculations';
import { hasPermission } from '../../domain/permissions';
import type { ChecklistItem, InspectionDocument, InspectionStatus } from '../../domain/types';
import { inspectionSchema } from '../../domain/validation';
import { useAppStore } from '../../store/useAppStore';
import { exportToCSV, formatDate, formatDateTime, nextRefCode } from '../../utils/format';
import { BrandLogo } from '../../components/ui/BrandLogo';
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

export function InspectionsPage() {
  const [searchParams] = useSearchParams();
  const { db, activeRole, activeBranchId, saveInspection, reviewInspection, pushToast } = useAppStore();

  const canCreate = hasPermission(activeRole, 'inspections', 'create');
  const canReview = hasPermission(activeRole, 'inspections', 'review') || hasPermission(activeRole, 'inspections', 'approve');
  const canExport = hasPermission(activeRole, 'inspections', 'export');

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [detailId, setDetailId] = useState<string | null>(searchParams.get('id'));
  const [printDoc, setPrintDoc] = useState<InspectionDocument | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [modalOpen, setModalOpen] = useState(searchParams.get('new') === '1');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const presetAssetId = searchParams.get('assetId') || '';

  const [form, setForm] = useState({
    docCode: nextRefCode(db.settings.numberPrefixes.inspection || 'DOC', db.inspections.map((i) => i.docCode)),
    assetId: presetAssetId || db.equipment[0]?.id || '',
    checklistVersion: 'CHK-v2.1 (Demo)',
    enteredResult: 'Recorded — Pending Review',
    observation: '',
    inspector: 'Karthik V. (Tech)',
    evidenceNote: '',
    documentVersion: 'v1.0',
    status: 'Submitted' as InspectionStatus,
    checklistItems: [
      { id: 'ci-1', label: 'Asset ID label matches registry entry', result: 'Recorded', note: '' },
      { id: 'ci-2', label: 'Location note matches corridor map label', result: 'Recorded', note: '' },
      { id: 'ci-3', label: 'Manual due date logged and visible', result: 'Recorded', note: '' },
    ] as ChecklistItem[],
  });

  const assetMap = useMemo(() => new Map(db.equipment.map((a) => [a.id, a])), [db.equipment]);
  const siteMap = useMemo(() => new Map(db.sites.map((s) => [s.id, s])), [db.sites]);
  const customerMap = useMemo(() => new Map(db.customers.map((c) => [c.id, c])), [db.customers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return filterByBranch(db.inspections, activeBranchId)
      .filter((i) => !i.archived)
      .filter((i) => (statusFilter === 'All' ? true : i.status === statusFilter))
      .filter((i) => {
        if (!q) return true;
        return (
          i.docCode.toLowerCase().includes(q) ||
          i.inspector.toLowerCase().includes(q) ||
          i.enteredResult.toLowerCase().includes(q) ||
          (assetMap.get(i.assetId)?.assetCode.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [db.inspections, activeBranchId, statusFilter, query, assetMap]);

  const detailDoc = db.inspections.find((i) => i.id === detailId) || null;

  const openNew = () => {
    setErrors({});
    setForm({
      docCode: nextRefCode(db.settings.numberPrefixes.inspection || 'DOC', db.inspections.map((i) => i.docCode)),
      assetId: presetAssetId || db.equipment[0]?.id || '',
      checklistVersion: 'CHK-v2.1 (Demo)',
      enteredResult: 'Recorded — Pending Review',
      observation: '',
      inspector: 'Karthik V. (Tech)',
      evidenceNote: '',
      documentVersion: 'v1.0',
      status: 'Submitted',
      checklistItems: [
        { id: 'ci-1', label: 'Asset ID label matches registry entry', result: 'Recorded', note: '' },
        { id: 'ci-2', label: 'Location note matches corridor map label', result: 'Recorded', note: '' },
        { id: 'ci-3', label: 'Manual due date logged and visible', result: 'Recorded', note: '' },
      ],
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = inspectionSchema.safeParse(form);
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
    const res = saveInspection({
      docCode: parsed.data.docCode,
      branchId: asset.branchId,
      assetId: asset.id,
      siteId: asset.siteId,
      customerId: asset.customerId,
      checklistVersion: parsed.data.checklistVersion,
      enteredResult: parsed.data.enteredResult,
      observation: form.observation,
      inspector: parsed.data.inspector,
      evidenceNote: form.evidenceNote,
      reviewer: 'Lakshmi Narayanan K.',
      approvalRecord: form.status === 'Draft' ? 'Not yet submitted' : 'Pending review',
      documentVersion: form.documentVersion,
      checklistItems: form.checklistItems,
      status: form.status,
    });
    if (!res.ok) {
      setErrors({ docCode: res.error || 'Could not save document.' });
      return;
    }
    setModalOpen(false);
  };

  const handleExport = () => {
    const rows = filtered.map((d) => ({
      'Doc Ref': d.docCode,
      Asset: assetMap.get(d.assetId)?.assetCode || '',
      Checklist: d.checklistVersion,
      Version: d.documentVersion,
      Result: d.enteredResult,
      Inspector: d.inspector,
      Reviewer: d.reviewer,
      Approval: d.approvalRecord,
      Status: d.status,
    }));
    exportToCSV('leo-firesafe-inspections.csv', rows);
    pushToast({ type: 'success', title: `Exported ${rows.length} inspection records` });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inspection Documentation"
        description="Configurable demo checklist & review workbench. Approved records are strictly fictional administrative documents — never safety certification."
        actions={
          <>
            {canExport && <Button variant="outline" size="sm" onClick={handleExport}><Download className="h-3.5 w-3.5" /> CSV</Button>}
            {canCreate && <Button size="sm" onClick={openNew}><Plus className="h-3.5 w-3.5" /> New Record</Button>}
          </>
        }
      />

      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search doc ref, asset ID, inspector…" className="pl-8 h-8 text-xs" />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 w-auto text-xs">
            <option value="All">All Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Submitted">Submitted</option>
            <option value="Approved">Approved</option>
            <option value="On Hold">On Hold</option>
            <option value="Rejected">Rejected</option>
          </Select>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState icon={<FileCheck2 className="h-5 w-5" />} title="No inspection documents" description="Create a new demo checklist record to start a review." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60">
                <tr>
                  <th className="px-4 py-2.5">Doc Ref</th>
                  <th className="px-4 py-2.5">Asset / Site</th>
                  <th className="px-4 py-2.5">Checklist</th>
                  <th className="px-4 py-2.5">Entered Result</th>
                  <th className="px-4 py-2.5">Inspector</th>
                  <th className="px-4 py-2.5">Reviewer</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filtered.map((doc) => (
                  <tr key={doc.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="px-4 py-2.5">
                      <button type="button" onClick={() => setDetailId(doc.id)} className="font-mono font-bold text-red-600 hover:underline dark:text-red-400 cursor-pointer">
                        {doc.docCode}
                      </button>
                      <div className="text-[10px] text-zinc-400">{doc.documentVersion}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-mono font-semibold">{assetMap.get(doc.assetId)?.assetCode || '—'}</div>
                      <div className="text-[11px] text-zinc-500">{siteMap.get(doc.siteId)?.name || '—'}</div>
                    </td>
                    <td className="px-4 py-2.5 text-[11px]">{doc.checklistVersion}</td>
                    <td className="max-w-[200px] truncate px-4 py-2.5">{doc.enteredResult}</td>
                    <td className="px-4 py-2.5">{doc.inspector}</td>
                    <td className="px-4 py-2.5 text-zinc-500">{doc.reviewer}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={doc.status} /></td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => setDetailId(doc.id)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 cursor-pointer" title="Review workbench"><Eye className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => setPrintDoc(doc)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 cursor-pointer" title="Printable demo certificate"><Printer className="h-3.5 w-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Review Workbench Drawer */}
      <Drawer
        open={Boolean(detailDoc)}
        onClose={() => { setDetailId(null); setReviewNote(''); }}
        title={detailDoc ? `Review Workbench: ${detailDoc.docCode}` : ''}
        subtitle={detailDoc ? `${detailDoc.checklistVersion} · ${detailDoc.documentVersion}` : ''}
        footer={
          detailDoc && (
            <>
              <Button variant="outline" size="sm" onClick={() => setPrintDoc(detailDoc)}>
                <Printer className="h-3.5 w-3.5" /> Printable Demo Record
              </Button>
              {canReview && (
                <>
                  <Button variant="outline" size="sm" onClick={() => { reviewInspection(detailDoc.id, 'On Hold', reviewNote); setReviewNote(''); }}>
                    <PauseCircle className="h-3.5 w-3.5" /> Hold
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => { reviewInspection(detailDoc.id, 'Rejected', reviewNote); setReviewNote(''); }}>
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </Button>
                  <Button size="sm" onClick={() => { reviewInspection(detailDoc.id, 'Approved', reviewNote); setReviewNote(''); }}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve (Demo)
                  </Button>
                </>
              )}
            </>
          )
        }
      >
        {detailDoc && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <strong>Demo Notice:</strong> Reviewing or approving this record updates local demo status only. It never implies real-world safety clearance or compliance certification.
            </div>

            <div className="flex items-center justify-between">
              <StatusBadge status={detailDoc.status} />
              {canReview && (detailDoc.status === 'Rejected' || detailDoc.status === 'On Hold') && (
                <Button variant="ghost" size="sm" onClick={() => reviewInspection(detailDoc.id, 'Submitted', 'Reopened for review')}>
                  <RotateCcw className="h-3.5 w-3.5" /> Reopen
                </Button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950/40">
              <div><div className="text-[10px] text-zinc-500">Asset</div><div className="font-mono font-bold">{assetMap.get(detailDoc.assetId)?.assetCode}</div></div>
              <div><div className="text-[10px] text-zinc-500">Inspector</div><div className="font-semibold">{detailDoc.inspector}</div></div>
              <div><div className="text-[10px] text-zinc-500">Reviewer</div><div className="font-semibold">{detailDoc.reviewer}</div></div>
              <div><div className="text-[10px] text-zinc-500">Approval Record</div><div className="font-semibold">{detailDoc.approvalRecord}</div></div>
            </div>

            <div>
              <h4 className="mb-1.5 font-semibold">Checklist Entries</h4>
              <div className="space-y-1.5">
                {detailDoc.checklistItems.map((ci) => (
                  <div key={ci.id} className="flex items-start justify-between gap-2 rounded-lg border border-zinc-200 p-2 dark:border-zinc-800">
                    <div>
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">{ci.label}</div>
                      {ci.note && <div className="text-[11px] text-zinc-500">{ci.note}</div>}
                    </div>
                    <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">{ci.result}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="mb-1 font-semibold">Observation &amp; Evidence Note</h4>
              <p className="rounded-lg border border-zinc-200 p-2.5 text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">{detailDoc.observation || '—'}</p>
              <p className="mt-1 text-[11px] text-zinc-500">Evidence ref: {detailDoc.evidenceNote || 'None'}</p>
            </div>

            {canReview && (
              <Field label="Reviewer Note (optional)">
                <Textarea rows={2} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} placeholder="Add reason for approval, hold, or rejection…" />
              </Field>
            )}

            <div>
              <h4 className="mb-1.5 font-semibold">Version History</h4>
              <div className="space-y-1.5 border-l-2 border-zinc-200 pl-3 dark:border-zinc-700">
                {detailDoc.versionHistory.map((v, i) => (
                  <div key={i} className="text-[11px]">
                    <div className="font-semibold text-zinc-900 dark:text-zinc-100">{v.version} · {v.status}</div>
                    <div className="text-zinc-500">{v.summary}</div>
                    <div className="text-[10px] text-zinc-400">{v.updatedBy} · {formatDateTime(v.updatedAt)}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Printable Demo Certificate Modal */}
      <Modal
        open={Boolean(printDoc)}
        onClose={() => setPrintDoc(null)}
        title={`Printable Demo Record — ${printDoc?.docCode ?? ''}`}
        maxWidth="max-w-3xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setPrintDoc(null)}>Close</Button>
            <Button onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> Print / Save PDF</Button>
          </>
        }
      >
        {printDoc && (
          <div className="print-surface rounded-xl border-2 border-zinc-300 bg-white p-6 text-zinc-900">
            <div className="flex items-start justify-between border-b-2 border-red-600 pb-4">
              <div className="flex items-center gap-3">
                <BrandLogo size="lg" />
                <div>
                  <h2 className="text-lg font-bold">{db.settings.companyName}</h2>
                  <p className="text-xs text-zinc-500">{db.settings.addressLabel}</p>
                </div>
              </div>
              <div className="text-right">
                <span className="inline-block rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">Non-Certified Demo</span>
                <div className="mt-1 font-mono text-sm font-bold">{printDoc.docCode}</div>
                <div className="text-[11px] text-zinc-500">Version {printDoc.documentVersion}</div>
              </div>
            </div>
            <div className="my-4 grid grid-cols-2 gap-4 text-xs">
              <div><strong>Customer:</strong> {customerMap.get(printDoc.customerId)?.name}</div>
              <div><strong>Site:</strong> {siteMap.get(printDoc.siteId)?.name}</div>
              <div><strong>Asset ID:</strong> {assetMap.get(printDoc.assetId)?.assetCode}</div>
              <div><strong>Checklist:</strong> {printDoc.checklistVersion}</div>
              <div><strong>Inspector:</strong> {printDoc.inspector}</div>
              <div><strong>Status:</strong> {printDoc.status}</div>
              <div><strong>Reviewer:</strong> {printDoc.reviewer}</div>
              <div><strong>Date:</strong> {formatDate(printDoc.updatedAt)}</div>
            </div>
            <table className="w-full border border-zinc-200 text-xs">
              <thead className="bg-zinc-100">
                <tr>
                  <th className="border border-zinc-200 px-3 py-1.5 text-left">Checklist Item</th>
                  <th className="border border-zinc-200 px-3 py-1.5 text-left">Entry</th>
                  <th className="border border-zinc-200 px-3 py-1.5 text-left">Note</th>
                </tr>
              </thead>
              <tbody>
                {printDoc.checklistItems.map((ci) => (
                  <tr key={ci.id}>
                    <td className="border border-zinc-200 px-3 py-1.5">{ci.label}</td>
                    <td className="border border-zinc-200 px-3 py-1.5 font-medium">{ci.result}</td>
                    <td className="border border-zinc-200 px-3 py-1.5 text-zinc-600">{ci.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 text-xs"><strong>Observation:</strong> {printDoc.observation}</p>
            <p className="mt-2 text-xs"><strong>Approval Record:</strong> {printDoc.approvalRecord}</p>
            <div className="mt-6 border-t border-zinc-200 pt-3 text-[10px] text-zinc-500">
              {db.settings.printFooterNote}
            </div>
          </div>
        )}
      </Modal>

      {/* New Doc Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Inspection Documentation (Demo)"
        subtitle="Non-certified local demonstration checklist."
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="inspection-form">Save Document</Button>
          </>
        }
      >
        <form id="inspection-form" onSubmit={handleSave} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Document Ref" required error={errors.docCode}>
            <Input value={form.docCode} onChange={(e) => setForm((p) => ({ ...p, docCode: e.target.value }))} />
          </Field>
          <Field label="Asset" required error={errors.assetId}>
            <Select value={form.assetId} onChange={(e) => setForm((p) => ({ ...p, assetId: e.target.value }))}>
              <option value="">Select asset…</option>
              {db.equipment.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.assetCode} — {a.equipmentTypeLabel}</option>)}
            </Select>
          </Field>
          <Field label="Checklist Version" required error={errors.checklistVersion}>
            <Input value={form.checklistVersion} onChange={(e) => setForm((p) => ({ ...p, checklistVersion: e.target.value }))} />
          </Field>
          <Field label="Document Version" required>
            <Input value={form.documentVersion} onChange={(e) => setForm((p) => ({ ...p, documentVersion: e.target.value }))} />
          </Field>
          <Field label="Inspector" required error={errors.inspector}>
            <Input value={form.inspector} onChange={(e) => setForm((p) => ({ ...p, inspector: e.target.value }))} />
          </Field>
          <Field label="Entered Result" required error={errors.enteredResult}>
            <Input value={form.enteredResult} onChange={(e) => setForm((p) => ({ ...p, enteredResult: e.target.value }))} />
          </Field>
          <Field label="Status">
            <Select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as InspectionStatus }))}>
              <option value="Draft">Draft</option>
              <option value="Submitted">Submitted</option>
            </Select>
          </Field>
          <Field label="Evidence Note (alias/ref)">
            <Input value={form.evidenceNote} onChange={(e) => setForm((p) => ({ ...p, evidenceNote: e.target.value }))} placeholder="Fictional file/photo ref" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Observation">
              <Textarea rows={2} value={form.observation} onChange={(e) => setForm((p) => ({ ...p, observation: e.target.value }))} />
            </Field>
          </div>
        </form>
      </Modal>
    </div>
  );
}
