import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  Download,
  Printer,
  Trash2,
  CreditCard,
  Ban,
  ReceiptIndianRupee,
  Eye,
} from 'lucide-react';
import { calculateInvoiceTotals, filterByBranch } from '../../domain/calculations';
import { hasPermission } from '../../domain/permissions';
import type { Invoice, InvoiceLineItem, LocalPayment } from '../../domain/types';
import { useAppStore } from '../../store/useAppStore';
import {
  exportToCSV,
  formatDate,
  formatINR,
  nextRefCode,
  todayISO,
  uid,
} from '../../utils/format';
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

export function BillingPage() {
  const [searchParams] = useSearchParams();
  const { db, activeRole, activeBranchId, saveInvoice, recordInvoicePayment, updateInvoiceStatus, pushToast } = useAppStore();

  const canCreate = hasPermission(activeRole, 'billing', 'create');
  const canApprove = hasPermission(activeRole, 'billing', 'approve');
  const canExport = hasPermission(activeRole, 'billing', 'export');

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [detailId, setDetailId] = useState<string | null>(searchParams.get('id'));
  const [printInv, setPrintInv] = useState<Invoice | null>(null);
  const [modalOpen, setModalOpen] = useState(searchParams.get('new') === '1');
  const [payModalInv, setPayModalInv] = useState<Invoice | null>(null);

  const [payForm, setPayForm] = useState({
    amount: 0,
    method: 'Bank Transfer (Demo)' as LocalPayment['method'],
    date: todayISO(),
    note: '',
  });
  const [payError, setPayError] = useState('');

  const [form, setForm] = useState({
    docType: 'Invoice' as 'Invoice' | 'Quote',
    customerId: db.customers[0]?.id || '',
    siteId: db.sites[0]?.id || '',
    visitRef: searchParams.get('visitRef') || '',
    contractId: '',
    taxLabel: db.settings.defaultTaxLabel || 'GST (Demo)',
    taxRatePercent: db.settings.defaultTaxRatePercent ?? 18,
    extraCharges: 0,
    issueDate: todayISO(),
    dueDate: todayISO(),
    renewalTaskDate: '',
    status: 'Posted' as Invoice['status'],
    notes: 'Synthetic demo invoice. Not a real tax document or payment demand.',
    lineItems: [
      { id: uid('li'), description: 'Service & Documentation Administration (Demo)', quantity: 1, rate: 12000, discountPercent: 0 },
    ] as InvoiceLineItem[],
  });

  const customerMap = useMemo(() => new Map(db.customers.map((c) => [c.id, c])), [db.customers]);
  const siteMap = useMemo(() => new Map(db.sites.map((s) => [s.id, s])), [db.sites]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return filterByBranch(db.invoices, activeBranchId)
      .filter((i) => !i.archived)
      .filter((i) => (statusFilter === 'All' ? true : i.status === statusFilter))
      .filter((i) => {
        if (!q) return true;
        const cust = customerMap.get(i.customerId)?.name.toLowerCase() ?? '';
        return i.invoiceCode.toLowerCase().includes(q) || cust.includes(q) || (i.visitRef?.toLowerCase().includes(q) ?? false);
      })
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate));
  }, [db.invoices, activeBranchId, statusFilter, query, customerMap]);

  const totalsPreview = useMemo(
    () => calculateInvoiceTotals(form.lineItems, form.taxRatePercent, form.extraCharges),
    [form.lineItems, form.taxRatePercent, form.extraCharges]
  );

  const detailInv = db.invoices.find((i) => i.id === detailId) || null;

  const openNew = () => {
    setForm({
      docType: 'Invoice',
      customerId: db.customers[0]?.id || '',
      siteId: db.sites[0]?.id || '',
      visitRef: searchParams.get('visitRef') || '',
      contractId: '',
      taxLabel: db.settings.defaultTaxLabel || 'GST (Demo)',
      taxRatePercent: db.settings.defaultTaxRatePercent ?? 18,
      extraCharges: 0,
      issueDate: todayISO(),
      dueDate: todayISO(),
      renewalTaskDate: '',
      status: 'Posted',
      notes: 'Synthetic demo invoice. Not a real tax document.',
      lineItems: [
        { id: uid('li'), description: 'Service & Documentation Administration (Demo)', quantity: 1, rate: 12000, discountPercent: 0 },
      ],
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cust = customerMap.get(form.customerId);
    if (!cust) return pushToast({ type: 'error', title: 'Select a valid customer' });
    const res = saveInvoice({
      ...form,
      branchId: cust.branchId,
      invoiceCode: nextRefCode(db.settings.numberPrefixes.invoice || 'BILL', db.invoices.map((i) => i.invoiceCode)),
    });
    if (!res.ok) {
      pushToast({ type: 'error', title: res.error || 'Could not save document' });
      return;
    }
    setModalOpen(false);
  };

  const openPaymentModal = (inv: Invoice) => {
    setPayModalInv(inv);
    setPayError('');
    setPayForm({
      amount: inv.balance,
      method: 'Bank Transfer (Demo)',
      date: todayISO(),
      note: '',
    });
  };

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalInv) return;
    const res = recordInvoicePayment(payModalInv.id, payForm);
    if (!res.ok) {
      setPayError(res.error || 'Payment rejected.');
      return;
    }
    setPayModalInv(null);
  };

  const handleExport = () => {
    const rows = filtered.map((i) => ({
      Invoice: i.invoiceCode,
      Type: i.docType,
      Customer: customerMap.get(i.customerId)?.name || '',
      Visit: i.visitRef || '',
      Subtotal: i.subtotal,
      Discount: i.discountTotal,
      Tax: i.taxTotal,
      Total: i.grandTotal,
      Paid: i.paidAmount,
      Balance: i.balance,
      Status: i.status,
      'Issue Date': i.issueDate,
    }));
    exportToCSV('leo-firesafe-billing.csv', rows);
    pushToast({ type: 'success', title: `Exported ${rows.length} billing documents` });
  };

  const summary = useMemo(() => {
    const active = filtered.filter((i) => i.docType === 'Invoice' && i.status !== 'Void');
    return {
      billed: active.reduce((s, i) => s + i.grandTotal, 0),
      collected: active.reduce((s, i) => s + i.paidAmount, 0),
      outstanding: active.reduce((s, i) => s + i.balance, 0),
    };
  }, [filtered]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Billing & Renewals"
        description="Demo invoices, quotes, local payment entries & configurable GST breakdown. No real payment gateway or tax submission."
        actions={
          <>
            {canExport && <Button variant="outline" size="sm" onClick={handleExport}><Download className="h-3.5 w-3.5" /> CSV</Button>}
            {canCreate && <Button size="sm" onClick={openNew}><Plus className="h-3.5 w-3.5" /> New Invoice / Quote</Button>}
          </>
        }
      />

      {/* Summary strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-3.5">
          <div className="text-[11px] font-medium text-zinc-500">Total Billed (Active Invoices)</div>
          <div className="mt-1 text-xl font-bold text-zinc-900 dark:text-zinc-100">{formatINR(summary.billed, db.settings.currencySymbol)}</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] font-medium text-zinc-500">Local Payments Recorded</div>
          <div className="mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-400">{formatINR(summary.collected, db.settings.currencySymbol)}</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] font-medium text-zinc-500">Open Balance</div>
          <div className="mt-1 text-xl font-bold text-red-600 dark:text-red-400">{formatINR(summary.outstanding, db.settings.currencySymbol)}</div>
        </Card>
      </div>

      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search invoice ref, customer, work order…" className="pl-8 h-8 text-xs" />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 w-auto text-xs">
            <option value="All">All Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Posted">Posted</option>
            <option value="Partially Paid">Partially Paid</option>
            <option value="Paid">Paid</option>
            <option value="Void">Void</option>
          </Select>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState icon={<ReceiptIndianRupee className="h-5 w-5" />} title="No billing records found" description="Create a demo quote or invoice from the button above." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60">
                <tr>
                  <th className="px-4 py-2.5">Ref</th>
                  <th className="px-4 py-2.5">Customer / Site</th>
                  <th className="px-4 py-2.5">Visit / Lines</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5 text-right">Paid</th>
                  <th className="px-4 py-2.5 text-right">Balance</th>
                  <th className="px-4 py-2.5">Due Date</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="px-4 py-2.5">
                      <button type="button" onClick={() => setDetailId(inv.id)} className="font-mono font-bold text-red-600 hover:underline dark:text-red-400 cursor-pointer">
                        {inv.invoiceCode}
                      </button>
                      <div className="text-[10px] text-zinc-400">{inv.docType}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">{customerMap.get(inv.customerId)?.name || '—'}</div>
                      <div className="text-[11px] text-zinc-500">{inv.siteId ? siteMap.get(inv.siteId)?.name : '—'}</div>
                    </td>
                    <td className="px-4 py-2.5 text-zinc-600 dark:text-zinc-400">
                      <div className="font-mono text-[11px]">{inv.visitRef || '—'}</div>
                      <div className="text-[10px]">{inv.lineItems.length} item line(s)</div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold">{formatINR(inv.grandTotal, db.settings.currencySymbol)}</td>
                    <td className="px-4 py-2.5 text-right text-emerald-700 dark:text-emerald-400">{formatINR(inv.paidAmount, db.settings.currencySymbol)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-red-600 dark:text-red-400">{formatINR(inv.balance, db.settings.currencySymbol)}</td>
                    <td className="px-4 py-2.5">{formatDate(inv.dueDate)}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={inv.status} /></td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => setDetailId(inv.id)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 cursor-pointer" title="View"><Eye className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => setPrintInv(inv)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 cursor-pointer" title="Print Demo Invoice"><Printer className="h-3.5 w-3.5" /></button>
                        {canApprove && inv.docType === 'Invoice' && inv.status !== 'Void' && inv.balance > 0 && (
                          <button type="button" onClick={() => openPaymentModal(inv)} className="rounded p-1 text-emerald-600 hover:bg-emerald-50 cursor-pointer" title="Record Payment"><CreditCard className="h-3.5 w-3.5" /></button>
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
        open={Boolean(detailInv)}
        onClose={() => setDetailId(null)}
        title={detailInv ? `${detailInv.invoiceCode} (${detailInv.docType})` : ''}
        subtitle={detailInv ? customerMap.get(detailInv.customerId)?.name : ''}
        footer={
          detailInv && (
            <>
              <Button variant="outline" size="sm" onClick={() => setPrintInv(detailInv)}><Printer className="h-3.5 w-3.5" /> Print Demo Invoice</Button>
              {canApprove && detailInv.status !== 'Void' && detailInv.paidAmount === 0 && (
                <Button variant="danger" size="sm" onClick={() => { updateInvoiceStatus(detailInv.id, 'Void', 'Reversed in local demo'); setDetailId(null); }}>
                  <Ban className="h-3.5 w-3.5" /> Void
                </Button>
              )}
              {canApprove && detailInv.docType === 'Invoice' && detailInv.status !== 'Void' && detailInv.balance > 0 && (
                <Button size="sm" onClick={() => openPaymentModal(detailInv)}>
                  <CreditCard className="h-3.5 w-3.5" /> Record Local Payment
                </Button>
              )}
            </>
          )
        }
      >
        {detailInv && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <StatusBadge status={detailInv.status} />
              <span className="font-bold text-base">{formatINR(detailInv.grandTotal, db.settings.currencySymbol)}</span>
            </div>
            <div className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-800 space-y-1.5">
              <div className="flex justify-between"><span className="text-zinc-500">Subtotal</span><span>{formatINR(detailInv.subtotal, db.settings.currencySymbol)}</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">Discount</span><span>-{formatINR(detailInv.discountTotal, db.settings.currencySymbol)}</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">Extra Charges</span><span>{formatINR(detailInv.extraCharges, db.settings.currencySymbol)}</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">{detailInv.taxLabel} ({detailInv.taxRatePercent}%)</span><span>{formatINR(detailInv.taxTotal, db.settings.currencySymbol)}</span></div>
              <div className="flex justify-between border-t border-zinc-200 pt-1.5 font-bold dark:border-zinc-800"><span>Grand Total</span><span>{formatINR(detailInv.grandTotal, db.settings.currencySymbol)}</span></div>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400"><span>Paid (Local)</span><span>{formatINR(detailInv.paidAmount, db.settings.currencySymbol)}</span></div>
              <div className="flex justify-between font-bold text-red-600 dark:text-red-400"><span>Balance</span><span>{formatINR(detailInv.balance, db.settings.currencySymbol)}</span></div>
            </div>

            <div>
              <h4 className="mb-1.5 font-semibold">Recorded Local Payments ({detailInv.payments.length})</h4>
              {detailInv.payments.length === 0 ? (
                <p className="text-zinc-500">No payments logged yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {detailInv.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between rounded-lg border border-zinc-200 p-2 dark:border-zinc-800">
                      <div>
                        <div className="font-mono font-bold">{p.refCode} · {p.method}</div>
                        <div className="text-[11px] text-zinc-500">{formatDate(p.date)} — {p.note || 'Recorded'}</div>
                      </div>
                      <span className="font-semibold text-emerald-700">{formatINR(p.amount, db.settings.currencySymbol)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* New Invoice Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Prepare Demo Invoice / Quote"
        subtitle="Configurable demo tax breakdown. Not a valid statutory tax invoice."
        maxWidth="max-w-3xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="inv-create-form">Save Document</Button>
          </>
        }
      >
        <form id="inv-create-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Document Type">
              <Select value={form.docType} onChange={(e) => setForm((p) => ({ ...p, docType: e.target.value as 'Invoice' | 'Quote' }))}>
                <option value="Invoice">Invoice (Demo)</option>
                <option value="Quote">Quote / Estimate (Demo)</option>
              </Select>
            </Field>
            <Field label="Customer" required>
              <Select value={form.customerId} onChange={(e) => setForm((p) => ({ ...p, customerId: e.target.value }))}>
                {db.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Linked Visit / WO">
              <Input value={form.visitRef} onChange={(e) => setForm((p) => ({ ...p, visitRef: e.target.value }))} placeholder="WO-0101" />
            </Field>
            <Field label="Issue Date"><Input type="date" value={form.issueDate} onChange={(e) => setForm((p) => ({ ...p, issueDate: e.target.value }))} /></Field>
            <Field label="Due Date"><Input type="date" value={form.dueDate} onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))} /></Field>
            <Field label="Tax Rate (%)"><Input type="number" min="0" max="50" step="0.5" value={form.taxRatePercent} onChange={(e) => setForm((p) => ({ ...p, taxRatePercent: Number(e.target.value) }))} /></Field>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Line Items</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setForm((p) => ({ ...p, lineItems: [...p.lineItems, { id: uid('li'), description: '', quantity: 1, rate: 1000, discountPercent: 0 }] }))}
              >
                <Plus className="h-3.5 w-3.5" /> Add Line
              </Button>
            </div>
            {form.lineItems.map((line, idx) => (
              <div key={line.id} className="grid grid-cols-12 gap-2 items-center">
                <Input
                  className="col-span-5 text-xs"
                  placeholder="Description"
                  value={line.description}
                  onChange={(e) => setForm((p) => ({ ...p, lineItems: p.lineItems.map((l, i) => (i === idx ? { ...l, description: e.target.value } : l)) }))}
                />
                <Input
                  className="col-span-2 text-xs"
                  type="number"
                  min="1"
                  placeholder="Qty"
                  value={line.quantity}
                  onChange={(e) => setForm((p) => ({ ...p, lineItems: p.lineItems.map((l, i) => (i === idx ? { ...l, quantity: Number(e.target.value) } : l)) }))}
                />
                <Input
                  className="col-span-2 text-xs"
                  type="number"
                  min="0"
                  placeholder="Rate"
                  value={line.rate}
                  onChange={(e) => setForm((p) => ({ ...p, lineItems: p.lineItems.map((l, i) => (i === idx ? { ...l, rate: Number(e.target.value) } : l)) }))}
                />
                <Input
                  className="col-span-2 text-xs"
                  type="number"
                  min="0"
                  max="100"
                  placeholder="Disc %"
                  value={line.discountPercent}
                  onChange={(e) => setForm((p) => ({ ...p, lineItems: p.lineItems.map((l, i) => (i === idx ? { ...l, discountPercent: Number(e.target.value) } : l)) }))}
                />
                <button
                  type="button"
                  disabled={form.lineItems.length <= 1}
                  onClick={() => setForm((p) => ({ ...p, lineItems: p.lineItems.filter((_, i) => i !== idx) }))}
                  className="col-span-1 flex justify-center text-zinc-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="flex justify-between"><span>Subtotal</span><span>{formatINR(totalsPreview.subtotal)}</span></div>
            <div className="flex justify-between"><span>Discount</span><span>-{formatINR(totalsPreview.discountTotal)}</span></div>
            <div className="flex justify-between"><span>CGST ({form.taxRatePercent / 2}%) + SGST ({form.taxRatePercent / 2}%)</span><span>{formatINR(totalsPreview.taxTotal)}</span></div>
            <div className="mt-1 flex justify-between border-t border-zinc-200 pt-1 text-sm font-bold dark:border-zinc-800">
              <span>Grand Total</span>
              <span className="text-red-600">{formatINR(totalsPreview.grandTotal)}</span>
            </div>
          </div>

          <Field label="Notes"><Textarea rows={2} value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} /></Field>
        </form>
      </Modal>

      {/* Payment Modal */}
      <Modal
        open={Boolean(payModalInv)}
        onClose={() => setPayModalInv(null)}
        title={`Record Local Payment — ${payModalInv?.invoiceCode ?? ''}`}
        subtitle="Simulated local payment entry only. No payment gateway."
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" onClick={() => setPayModalInv(null)}>Cancel</Button>
            <Button type="submit" form="pay-form">Post Payment</Button>
          </>
        }
      >
        <form id="pay-form" onSubmit={handleRecordPayment} className="space-y-3">
          {payError && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{payError}</div>}
          <Field label={`Amount (Open balance: ${formatINR(payModalInv?.balance ?? 0)})`} required>
            <Input type="number" step="0.01" min="1" value={payForm.amount} onChange={(e) => setPayForm((p) => ({ ...p, amount: Number(e.target.value) }))} />
          </Field>
          <Field label="Method (Demo)">
            <Select value={payForm.method} onChange={(e) => setPayForm((p) => ({ ...p, method: e.target.value as LocalPayment['method'] }))}>
              <option value="Bank Transfer (Demo)">Bank Transfer (Demo)</option>
              <option value="UPI (Demo)">UPI (Demo)</option>
              <option value="Cheque (Demo)">Cheque (Demo)</option>
              <option value="Cash (Demo)">Cash (Demo)</option>
            </Select>
          </Field>
          <Field label="Payment Date"><Input type="date" value={payForm.date} onChange={(e) => setPayForm((p) => ({ ...p, date: e.target.value }))} /></Field>
          <Field label="Note"><Input value={payForm.note} onChange={(e) => setPayForm((p) => ({ ...p, note: e.target.value }))} /></Field>
        </form>
      </Modal>

      {/* Printable Demo Invoice */}
      <Modal
        open={Boolean(printInv)}
        onClose={() => setPrintInv(null)}
        title={`Printable Demo ${printInv?.docType ?? ''} — ${printInv?.invoiceCode ?? ''}`}
        maxWidth="max-w-3xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setPrintInv(null)}>Close</Button>
            <Button onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> Print / Save PDF</Button>
          </>
        }
      >
        {printInv && (
          <div className="print-surface rounded-xl border-2 border-zinc-300 bg-white p-6 text-zinc-900 text-xs">
            <div className="flex items-start justify-between border-b-2 border-red-600 pb-4">
              <div className="flex items-center gap-3">
                <BrandLogo size="lg" />
                <div>
                  <h2 className="text-lg font-bold">{db.settings.companyName}</h2>
                  <p className="text-zinc-500">{db.settings.addressLabel}</p>
                  <p className="text-[11px] text-zinc-500">GSTIN: {db.settings.gstinDemoPlaceholder}</p>
                </div>
              </div>
              <div className="text-right">
                <span className="inline-block rounded bg-zinc-900 px-2 py-0.5 text-[10px] font-bold uppercase text-white">Demo {printInv.docType}</span>
                <div className="mt-1 font-mono text-sm font-bold">{printInv.invoiceCode}</div>
                <div className="text-[11px] text-zinc-500">Issue: {formatDate(printInv.issueDate)}</div>
              </div>
            </div>
            <div className="my-4">
              <strong>Bill To:</strong> {customerMap.get(printInv.customerId)?.name} ({customerMap.get(printInv.customerId)?.gstinDemoPlaceholder})
            </div>
            <table className="w-full border border-zinc-200">
              <thead className="bg-zinc-100">
                <tr>
                  <th className="border border-zinc-200 px-3 py-1.5 text-left">Description</th>
                  <th className="border border-zinc-200 px-3 py-1.5 text-right">Qty</th>
                  <th className="border border-zinc-200 px-3 py-1.5 text-right">Rate</th>
                  <th className="border border-zinc-200 px-3 py-1.5 text-right">Disc %</th>
                  <th className="border border-zinc-200 px-3 py-1.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {printInv.lineItems.map((l) => (
                  <tr key={l.id}>
                    <td className="border border-zinc-200 px-3 py-1.5">{l.description}</td>
                    <td className="border border-zinc-200 px-3 py-1.5 text-right">{l.quantity}</td>
                    <td className="border border-zinc-200 px-3 py-1.5 text-right">{formatINR(l.rate)}</td>
                    <td className="border border-zinc-200 px-3 py-1.5 text-right">{l.discountPercent}%</td>
                    <td className="border border-zinc-200 px-3 py-1.5 text-right">{formatINR(l.quantity * l.rate * (1 - l.discountPercent / 100))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="ml-auto mt-4 w-64 space-y-1">
              <div className="flex justify-between"><span>Subtotal:</span><span>{formatINR(printInv.subtotal)}</span></div>
              <div className="flex justify-between"><span>Discount:</span><span>-{formatINR(printInv.discountTotal)}</span></div>
              <div className="flex justify-between"><span>{printInv.taxLabel} ({printInv.taxRatePercent}%):</span><span>{formatINR(printInv.taxTotal)}</span></div>
              <div className="flex justify-between border-t border-zinc-300 pt-1 text-sm font-bold"><span>Total:</span><span>{formatINR(printInv.grandTotal)}</span></div>
              <div className="flex justify-between"><span>Paid:</span><span>{formatINR(printInv.paidAmount)}</span></div>
              <div className="flex justify-between font-bold text-red-600"><span>Balance:</span><span>{formatINR(printInv.balance)}</span></div>
            </div>
            <div className="mt-6 border-t border-zinc-200 pt-3 text-[10px] text-zinc-500">
              {db.settings.printFooterNote}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
