import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  Package,
  ArrowLeftRight,
  History,
  Edit3,
} from 'lucide-react';
import { filterByBranch, getAvailableStock, getOnHandStock } from '../../domain/calculations';
import { hasPermission } from '../../domain/permissions';
import type { InventoryItem, StockMovementType } from '../../domain/types';
import { inventorySchema } from '../../domain/validation';
import { useAppStore } from '../../store/useAppStore';
import { exportToCSV, formatDateTime, formatINR, nextRefCode } from '../../utils/format';
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Tabs,
} from '../../components/ui/primitives';

export function InventoryPage() {
  const { db, activeRole, activeBranchId, saveInventoryItem, recordStockMovement, pushToast } = useAppStore();

  const canCreate = hasPermission(activeRole, 'inventory', 'create');
  const canEdit = hasPermission(activeRole, 'inventory', 'edit');
  const canExport = hasPermission(activeRole, 'inventory', 'export');

  const [tab, setTab] = useState<'items' | 'ledger'>('items');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [movModalOpen, setMovModalOpen] = useState(false);
  const [movForm, setMovForm] = useState({
    itemId: '',
    type: 'Issue' as StockMovementType,
    quantity: 1,
    linkedJobRef: '',
    note: '',
  });
  const [movError, setMovError] = useState('');

  const [form, setForm] = useState({
    sku: '',
    name: '',
    branchId: activeBranchId === 'all' ? db.branches[0]?.id || 'br-chn' : activeBranchId,
    assetTypeLabel: db.settings.equipmentTypes[0] || 'ABC Dry Powder Label',
    unit: 'unit',
    receivedQty: 10,
    heldQty: 0,
    issuedQty: 0,
    returnedQty: 0,
    reorderLevel: 5,
    unitRate: 250,
    supplier: '',
  });

  const itemMap = useMemo(() => new Map(db.inventory.map((i) => [i.id, i])), [db.inventory]);
  const branchMap = useMemo(() => new Map(db.branches.map((b) => [b.id, b])), [db.branches]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return filterByBranch(db.inventory, activeBranchId)
      .filter((i) => !i.archived)
      .filter((i) => (statusFilter === 'All' ? true : i.status === statusFilter))
      .filter((i) => !q || i.sku.toLowerCase().includes(q) || i.name.toLowerCase().includes(q) || i.supplier.toLowerCase().includes(q));
  }, [db.inventory, activeBranchId, statusFilter, query]);

  const filteredMovements = useMemo(() => {
    const q = query.trim().toLowerCase();
    return filterByBranch(db.stockMovements, activeBranchId).filter((m) => {
      if (!q) return true;
      const item = itemMap.get(m.itemId);
      return m.refCode.toLowerCase().includes(q) || m.note.toLowerCase().includes(q) || (item?.sku.toLowerCase().includes(q) ?? false);
    });
  }, [db.stockMovements, activeBranchId, query, itemMap]);

  const openNewItem = () => {
    setEditing(null);
    setErrors({});
    setForm({
      sku: nextRefCode('SKU', db.inventory.map((i) => i.sku)),
      name: '',
      branchId: activeBranchId === 'all' ? db.branches[0]?.id || 'br-chn' : activeBranchId,
      assetTypeLabel: db.settings.equipmentTypes[0] || 'ABC Dry Powder Label',
      unit: 'unit',
      receivedQty: 10,
      heldQty: 0,
      issuedQty: 0,
      returnedQty: 0,
      reorderLevel: 5,
      unitRate: 250,
      supplier: '',
    });
    setItemModalOpen(true);
  };

  const openEditItem = (item: InventoryItem) => {
    setEditing(item);
    setErrors({});
    setForm({
      sku: item.sku,
      name: item.name,
      branchId: item.branchId,
      assetTypeLabel: item.assetTypeLabel,
      unit: item.unit,
      receivedQty: item.receivedQty,
      heldQty: item.heldQty,
      issuedQty: item.issuedQty,
      returnedQty: item.returnedQty,
      reorderLevel: item.reorderLevel,
      unitRate: item.unitRate,
      supplier: item.supplier,
    });
    setItemModalOpen(true);
  };

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = inventorySchema.safeParse(form);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) errs[String(issue.path[0] || 'form')] = issue.message;
      setErrors(errs);
      return;
    }
    const res = saveInventoryItem({ id: editing?.id, branchId: form.branchId, ...parsed.data });
    if (!res.ok) {
      setErrors({ sku: res.error || 'Could not save SKU.' });
      return;
    }
    setItemModalOpen(false);
  };

  const openMovement = (item?: InventoryItem) => {
    setMovError('');
    setMovForm({
      itemId: item?.id || db.inventory[0]?.id || '',
      type: 'Issue',
      quantity: 1,
      linkedJobRef: '',
      note: '',
    });
    setMovModalOpen(true);
  };

  const handleMovement = (e: React.FormEvent) => {
    e.preventDefault();
    const res = recordStockMovement(movForm);
    if (!res.ok) {
      setMovError(res.error || 'Movement rejected.');
      return;
    }
    setMovModalOpen(false);
  };

  const handleExport = () => {
    const rows = filteredItems.map((i) => ({
      SKU: i.sku,
      Item: i.name,
      Branch: branchMap.get(i.branchId)?.code || '',
      Type: i.assetTypeLabel,
      Received: i.receivedQty,
      Held: i.heldQty,
      Issued: i.issuedQty,
      Returned: i.returnedQty,
      Available: getAvailableStock(i),
      'Unit Rate': i.unitRate,
      Supplier: i.supplier,
      Status: i.status,
    }));
    exportToCSV('leo-firesafe-inventory.csv', rows);
    pushToast({ type: 'success', title: `Exported ${rows.length} SKUs` });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inventory & Workshop"
        description="Track consumables, receipts, issues and returns with negative-stock prevention. Administrative records only."
        actions={
          <>
            {canExport && <Button variant="outline" size="sm" onClick={handleExport}><Download className="h-3.5 w-3.5" /> CSV</Button>}
            {canEdit && <Button variant="outline" size="sm" onClick={() => openMovement()}><ArrowLeftRight className="h-3.5 w-3.5" /> Record Movement</Button>}
            {canCreate && <Button size="sm" onClick={openNewItem}><Plus className="h-3.5 w-3.5" /> Add SKU</Button>}
          </>
        }
      />

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'items', label: 'Stock Catalogue', count: filteredItems.length },
          { value: 'ledger', label: 'Movement Ledger', count: filteredMovements.length },
        ]}
      />

      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search SKU, item name, supplier…" className="pl-8 h-8 text-xs" />
          </div>
          {tab === 'items' && (
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 w-auto text-xs">
              <option value="All">All Statuses</option>
              <option value="In Stock">In Stock</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Out of Stock">Out of Stock</option>
            </Select>
          )}
        </div>
      </Card>

      {tab === 'items' ? (
        filteredItems.length === 0 ? (
          <EmptyState icon={<Package className="h-5 w-5" />} title="No inventory SKUs" description="Add a consumable SKU or adjust filters." />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60">
                  <tr>
                    <th className="px-4 py-2.5">SKU</th>
                    <th className="px-4 py-2.5">Item Name</th>
                    <th className="px-4 py-2.5">Asset Type Label</th>
                    <th className="px-4 py-2.5 text-right">Received</th>
                    <th className="px-4 py-2.5 text-right">Issued</th>
                    <th className="px-4 py-2.5 text-right">Returned</th>
                    <th className="px-4 py-2.5 text-right">Held / Avail</th>
                    <th className="px-4 py-2.5 text-right">Rate</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {filteredItems.map((i) => {
                    const available = getAvailableStock(i);
                    const onHand = getOnHandStock(i);
                    return (
                      <tr key={i.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="px-4 py-2.5">
                          <div className="font-mono font-bold text-zinc-900 dark:text-zinc-100">{i.sku}</div>
                          <div className="text-[10px] text-zinc-400">{branchMap.get(i.branchId)?.code}</div>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-zinc-900 dark:text-zinc-100">{i.name}</div>
                          <div className="text-[11px] text-zinc-500">{i.supplier}</div>
                        </td>
                        <td className="px-4 py-2.5 text-zinc-600 dark:text-zinc-400">{i.assetTypeLabel}</td>
                        <td className="px-4 py-2.5 text-right">{i.receivedQty}</td>
                        <td className="px-4 py-2.5 text-right">{i.issuedQty}</td>
                        <td className="px-4 py-2.5 text-right">{i.returnedQty}</td>
                        <td className="px-4 py-2.5 text-right">
                          <span className="text-zinc-500">{i.heldQty}</span> / <strong className={available <= 0 ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}>{available}</strong>
                          <div className="text-[10px] text-zinc-400">On-hand: {onHand} {i.unit}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium">{formatINR(i.unitRate, db.settings.currencySymbol)}</td>
                        <td className="px-4 py-2.5"><StatusBadge status={i.status} /></td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && (
                              <>
                                <button type="button" onClick={() => openMovement(i)} className="rounded p-1 text-red-600 hover:bg-red-50 cursor-pointer" title="Record stock movement"><ArrowLeftRight className="h-3.5 w-3.5" /></button>
                                <button type="button" onClick={() => openEditItem(i)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 cursor-pointer" title="Edit SKU"><Edit3 className="h-3.5 w-3.5" /></button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )
      ) : (
        <Card className="overflow-hidden">
          {filteredMovements.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              <History className="mx-auto mb-2 h-5 w-5 text-zinc-400" />
              No stock movements recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60">
                  <tr>
                    <th className="px-4 py-2.5">Ref</th>
                    <th className="px-4 py-2.5">SKU / Item</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5 text-right">Qty</th>
                    <th className="px-4 py-2.5">Linked Job</th>
                    <th className="px-4 py-2.5">Note</th>
                    <th className="px-4 py-2.5">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {filteredMovements.map((m) => {
                    const it = itemMap.get(m.itemId);
                    return (
                      <tr key={m.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="px-4 py-2.5 font-mono font-bold text-zinc-700 dark:text-zinc-300">{m.refCode}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-mono font-semibold">{it?.sku}</div>
                          <div className="text-[11px] text-zinc-500">{it?.name}</div>
                        </td>
                        <td className="px-4 py-2.5 font-semibold">{m.type}</td>
                        <td className="px-4 py-2.5 text-right font-bold">{m.quantity} {it?.unit}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-red-600">{m.linkedJobRef || '—'}</td>
                        <td className="px-4 py-2.5 text-zinc-600 dark:text-zinc-400">{m.note}</td>
                        <td className="px-4 py-2.5 text-[11px] text-zinc-500">{formatDateTime(m.timestamp)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* SKU Modal */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editing ? `Edit SKU ${editing.sku}` : 'Add Inventory SKU'}
        footer={
          <>
            <Button variant="outline" onClick={() => setItemModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="inv-form">Save SKU</Button>
          </>
        }
      >
        <form id="inv-form" onSubmit={handleSaveItem} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Item SKU" required error={errors.sku}><Input value={form.sku} onChange={(e) => setForm((p) => ({ ...p, sku: e.target.value }))} /></Field>
          <Field label="Item Name" required error={errors.name}><Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} /></Field>
          <Field label="Branch"><Select value={form.branchId} onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value }))}>{db.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
          <Field label="Asset Type Label"><Select value={form.assetTypeLabel} onChange={(e) => setForm((p) => ({ ...p, assetTypeLabel: e.target.value }))}>{db.settings.equipmentTypes.map((t) => <option key={t} value={t}>{t}</option>)}</Select></Field>
          <Field label="Unit" required><Input value={form.unit} onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))} placeholder="unit, pack, box" /></Field>
          <Field label="Supplier" required error={errors.supplier}><Input value={form.supplier} onChange={(e) => setForm((p) => ({ ...p, supplier: e.target.value }))} /></Field>
          <Field label="Received Qty"><Input type="number" min="0" value={form.receivedQty} onChange={(e) => setForm((p) => ({ ...p, receivedQty: Number(e.target.value) }))} /></Field>
          <Field label="Held Qty"><Input type="number" min="0" value={form.heldQty} onChange={(e) => setForm((p) => ({ ...p, heldQty: Number(e.target.value) }))} /></Field>
          <Field label="Issued Qty"><Input type="number" min="0" value={form.issuedQty} onChange={(e) => setForm((p) => ({ ...p, issuedQty: Number(e.target.value) }))} /></Field>
          <Field label="Returned Qty"><Input type="number" min="0" value={form.returnedQty} onChange={(e) => setForm((p) => ({ ...p, returnedQty: Number(e.target.value) }))} /></Field>
          <Field label="Reorder Level"><Input type="number" min="0" value={form.reorderLevel} onChange={(e) => setForm((p) => ({ ...p, reorderLevel: Number(e.target.value) }))} /></Field>
          <Field label="Unit Rate (INR)"><Input type="number" min="0" value={form.unitRate} onChange={(e) => setForm((p) => ({ ...p, unitRate: Number(e.target.value) }))} /></Field>
        </form>
      </Modal>

      {/* Stock Movement Modal */}
      <Modal
        open={movModalOpen}
        onClose={() => setMovModalOpen(false)}
        title="Record Stock Movement"
        subtitle="Negative inventory is strictly blocked."
        footer={
          <>
            <Button variant="outline" onClick={() => setMovModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="mov-form">Post Movement</Button>
          </>
        }
      >
        <form id="mov-form" onSubmit={handleMovement} className="space-y-3">
          {movError && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{movError}</div>}
          <Field label="Inventory Item" required>
            <Select value={movForm.itemId} onChange={(e) => setMovForm((p) => ({ ...p, itemId: e.target.value }))}>
              {db.inventory.filter((i) => !i.archived).map((i) => (
                <option key={i.id} value={i.id}>{i.sku} — {i.name} (Avail: {getAvailableStock(i)} {i.unit})</option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Movement Type" required>
              <Select value={movForm.type} onChange={(e) => setMovForm((p) => ({ ...p, type: e.target.value as StockMovementType }))}>
                <option value="Receive">Receive (+)</option>
                <option value="Issue">Issue (-)</option>
                <option value="Return">Return (+)</option>
                <option value="Hold">Hold (reserve)</option>
                <option value="Release">Release (unhold)</option>
              </Select>
            </Field>
            <Field label="Quantity" required>
              <Input type="number" min="1" value={movForm.quantity} onChange={(e) => setMovForm((p) => ({ ...p, quantity: Number(e.target.value) }))} />
            </Field>
          </div>
          <Field label="Linked Work Order (optional)">
            <Select value={movForm.linkedJobRef} onChange={(e) => setMovForm((p) => ({ ...p, linkedJobRef: e.target.value }))}>
              <option value="">None</option>
              {db.serviceRecords.map((sr) => <option key={sr.id} value={sr.workOrderCode}>{sr.workOrderCode}</option>)}
            </Select>
          </Field>
          <Field label="Note">
            <Input value={movForm.note} onChange={(e) => setMovForm((p) => ({ ...p, note: e.target.value }))} placeholder="Reason or batch note…" />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
