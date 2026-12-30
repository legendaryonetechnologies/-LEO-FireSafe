import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  LayoutGrid,
  Table2,
  Search,
  Download,
  Upload,
  Archive,
  RotateCcw,
  Eye,
  Edit3,
  Copy,
  Wrench,
  FileCheck2,
  Building2,
} from 'lucide-react';
import { filterByBranch, getEquipmentDueBucket } from '../../domain/calculations';
import { hasPermission } from '../../domain/permissions';
import type { Customer, EquipmentAsset, EquipmentStatus, Site } from '../../domain/types';
import { equipmentSchema } from '../../domain/validation';
import { useAppStore } from '../../store/useAppStore';
import {
  cn,
  exportToCSV,
  exportToExcel,
  formatDate,
  nextRefCode,
  parseSpreadsheetFile,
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
  Tabs,
  Textarea,
} from '../../components/ui/primitives';

export function SitesEquipmentPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    db,
    activeRole,
    activeBranchId,
    saveEquipment,
    saveCustomer,
    saveSite,
    archiveEquipment,
    bulkArchiveEquipment,
    importEquipmentBatch,
    pushToast,
  } = useAppStore();

  const canCreate = hasPermission(activeRole, 'sites_equipment', 'create');
  const canEdit = hasPermission(activeRole, 'sites_equipment', 'edit');
  const canArchive = hasPermission(activeRole, 'sites_equipment', 'archive');
  const canExport = hasPermission(activeRole, 'sites_equipment', 'export');

  const initialTab = searchParams.get('tab') === 'customers' ? 'customers' : searchParams.get('tab') === 'sites' ? 'sites' : 'assets';
  const [tab, setTab] = useState<'assets' | 'customers' | 'sites'>(initialTab);
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get('filter') === 'overdue' ? 'Overdue' : searchParams.get('filter') === 'due' ? 'DueFilter' : 'All');
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState<'dueDate' | 'assetCode' | 'updatedAt'>('dueDate');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [detailId, setDetailId] = useState<string | null>(searchParams.get('asset'));

  // Modals
  const [assetModalOpen, setAssetModalOpen] = useState(searchParams.get('new') === '1');
  const [editingAsset, setEditingAsset] = useState<EquipmentAsset | null>(null);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importPreview, setImportPreview] = useState<{ headers: string[]; rows: Record<string, string>[] } | null>(null);
  const [importMapping, setImportMapping] = useState<Record<string, string>>({});

  // Form states
  const [assetForm, setAssetForm] = useState({
    assetCode: '',
    customerId: '',
    siteId: '',
    branchId: activeBranchId === 'all' ? db.branches[0]?.id || 'br-chn' : activeBranchId,
    equipmentTypeLabel: db.settings.equipmentTypes[0] || 'ABC Dry Powder Label',
    serial: '',
    capacityValue: 6,
    capacityUnit: 'kg',
    locationNote: '',
    installDate: todayISO(),
    dueDate: todayISO(),
    status: 'Active' as EquipmentStatus,
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const [customerForm, setCustomerForm] = useState({
    id: undefined as string | undefined,
    refCode: '',
    name: '',
    branchId: activeBranchId === 'all' ? db.branches[0]?.id || 'br-chn' : activeBranchId,
    segment: 'Commercial',
    contactAlias: '',
    emailPlaceholder: '',
    phonePlaceholder: '',
    gstinDemoPlaceholder: '',
    status: 'Active' as Customer['status'],
  });

  const [siteForm, setSiteForm] = useState({
    id: undefined as string | undefined,
    refCode: '',
    customerId: '',
    branchId: activeBranchId === 'all' ? db.branches[0]?.id || 'br-chn' : activeBranchId,
    name: '',
    addressLabel: '',
    zoneLabel: '',
    siteContactAlias: '',
    status: 'Active' as Site['status'],
  });

  const customerMap = useMemo(() => new Map(db.customers.map((c) => [c.id, c])), [db.customers]);
  const siteMap = useMemo(() => new Map(db.sites.map((s) => [s.id, s])), [db.sites]);
  const branchMap = useMemo(() => new Map(db.branches.map((b) => [b.id, b])), [db.branches]);

  const filteredAssets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return filterByBranch(db.equipment, activeBranchId)
      .filter((e) => (showArchived ? true : !e.archived))
      .filter((e) => {
        if (statusFilter === 'DueFilter') {
          const b = getEquipmentDueBucket(e, db.settings.dueSoonDays);
          return b === 'overdue' || b === 'due_soon';
        }
        if (statusFilter !== 'All') return e.status === statusFilter;
        return true;
      })
      .filter((e) => {
        if (!q) return true;
        const cust = customerMap.get(e.customerId)?.name.toLowerCase() ?? '';
        const site = siteMap.get(e.siteId)?.name.toLowerCase() ?? '';
        return (
          e.assetCode.toLowerCase().includes(q) ||
          e.serial.toLowerCase().includes(q) ||
          e.equipmentTypeLabel.toLowerCase().includes(q) ||
          cust.includes(q) ||
          site.includes(q)
        );
      })
      .sort((a, b) => a[sortBy].localeCompare(b[sortBy]));
  }, [db.equipment, activeBranchId, showArchived, statusFilter, query, sortBy, customerMap, siteMap, db.settings.dueSoonDays]);

  const filteredCustomers = useMemo(
    () =>
      filterByBranch(db.customers, activeBranchId).filter(
        (c) => !query.trim() || c.name.toLowerCase().includes(query.toLowerCase()) || c.refCode.toLowerCase().includes(query.toLowerCase())
      ),
    [db.customers, activeBranchId, query]
  );

  const filteredSites = useMemo(
    () =>
      filterByBranch(db.sites, activeBranchId).filter(
        (s) => !query.trim() || s.name.toLowerCase().includes(query.toLowerCase()) || s.refCode.toLowerCase().includes(query.toLowerCase())
      ),
    [db.sites, activeBranchId, query]
  );

  const detailAsset = useMemo(() => db.equipment.find((e) => e.id === detailId) || null, [db.equipment, detailId]);
  const detailServices = useMemo(
    () => (detailAsset ? db.serviceRecords.filter((s) => s.assetId === detailAsset.id) : []),
    [db.serviceRecords, detailAsset]
  );
  const detailInspections = useMemo(
    () => (detailAsset ? db.inspections.filter((i) => i.assetId === detailAsset.id) : []),
    [db.inspections, detailAsset]
  );

  const openNewAsset = (duplicateFrom?: EquipmentAsset) => {
    setEditingAsset(null);
    setFormErrors({});
    const nextCode = nextRefCode(db.settings.numberPrefixes.asset || 'FSA', db.equipment.map((e) => e.assetCode));
    const defaultCust = duplicateFrom?.customerId || db.customers[0]?.id || '';
    const defaultSite = duplicateFrom?.siteId || db.sites.find((s) => s.customerId === defaultCust)?.id || db.sites[0]?.id || '';
    setAssetForm({
      assetCode: nextCode,
      customerId: defaultCust,
      siteId: defaultSite,
      branchId: duplicateFrom?.branchId || (activeBranchId === 'all' ? db.branches[0]?.id || 'br-chn' : activeBranchId),
      equipmentTypeLabel: duplicateFrom?.equipmentTypeLabel || db.settings.equipmentTypes[0] || 'ABC Dry Powder Label',
      serial: duplicateFrom ? `${duplicateFrom.serial}-COPY` : '',
      capacityValue: duplicateFrom?.capacityValue || 6,
      capacityUnit: duplicateFrom?.capacityUnit || 'kg',
      locationNote: duplicateFrom?.locationNote || '',
      installDate: duplicateFrom?.installDate || todayISO(),
      dueDate: duplicateFrom?.dueDate || todayISO(),
      status: 'Active',
    });
    setAssetModalOpen(true);
  };

  const openEditAsset = (asset: EquipmentAsset) => {
    setEditingAsset(asset);
    setFormErrors({});
    setAssetForm({
      assetCode: asset.assetCode,
      customerId: asset.customerId,
      siteId: asset.siteId,
      branchId: asset.branchId,
      equipmentTypeLabel: asset.equipmentTypeLabel,
      serial: asset.serial,
      capacityValue: asset.capacityValue,
      capacityUnit: asset.capacityUnit,
      locationNote: asset.locationNote,
      installDate: asset.installDate,
      dueDate: asset.dueDate,
      status: asset.status,
    });
    setAssetModalOpen(true);
  };

  const handleSaveAsset = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = equipmentSchema.safeParse(assetForm);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        errs[String(issue.path[0] || 'form')] = issue.message;
      }
      setFormErrors(errs);
      return;
    }
    const site = siteMap.get(parsed.data.siteId);
    const res = saveEquipment({
      id: editingAsset?.id,
      ...parsed.data,
      branchId: site?.branchId || assetForm.branchId,
    });
    if (!res.ok) {
      setFormErrors({ assetCode: res.error || 'Could not save asset.' });
      return;
    }
    setAssetModalOpen(false);
  };

  const handleExport = (format: 'csv' | 'xlsx') => {
    const rows = filteredAssets.map((a) => ({
      'Asset ID': a.assetCode,
      Customer: customerMap.get(a.customerId)?.name || '',
      Site: siteMap.get(a.siteId)?.name || '',
      Branch: branchMap.get(a.branchId)?.code || '',
      Type: a.equipmentTypeLabel,
      Serial: a.serial,
      Capacity: `${a.capacityValue} ${a.capacityUnit}`,
      'Install Date': a.installDate,
      'Due Date': a.dueDate,
      Status: a.status,
      Location: a.locationNote,
    }));
    if (format === 'csv') exportToCSV('leo-firesafe-equipment.csv', rows);
    else exportToExcel('leo-firesafe-equipment.xlsx', 'Equipment', rows);
    pushToast({ type: 'success', title: `Exported ${rows.length} equipment rows (${format.toUpperCase()})` });
  };

  const handleFileImport = async (file: File) => {
    try {
      const parsed = await parseSpreadsheetFile(file);
      setImportPreview(parsed);
      setImportMapping({
        assetCode: parsed.headers.find((h) => /asset|id|code/i.test(h)) || parsed.headers[0] || '',
        serial: parsed.headers.find((h) => /serial/i.test(h)) || '',
        equipmentTypeLabel: parsed.headers.find((h) => /type/i.test(h)) || '',
        capacityValue: parsed.headers.find((h) => /cap/i.test(h)) || '',
        dueDate: parsed.headers.find((h) => /due/i.test(h)) || '',
      });
    } catch {
      pushToast({ type: 'error', title: 'Could not parse spreadsheet file' });
    }
  };

  const commitImport = () => {
    if (!importPreview) return;
    const defaultCustomer = db.customers[0];
    const defaultSite = db.sites[0];
    if (!defaultCustomer || !defaultSite) return;
    const items = importPreview.rows
      .map((row) => {
        const assetCode = (row[importMapping.assetCode] || '').trim();
        if (!assetCode) return null;
        return {
          assetCode,
          customerId: defaultCustomer.id,
          siteId: defaultSite.id,
          branchId: defaultSite.branchId,
          equipmentTypeLabel: row[importMapping.equipmentTypeLabel] || db.settings.equipmentTypes[0] || 'ABC Dry Powder Label',
          serial: row[importMapping.serial] || `IMP-${assetCode}`,
          capacityValue: Math.max(1, Number(row[importMapping.capacityValue]) || 6),
          capacityUnit: 'kg',
          locationNote: 'Imported from CSV/Excel',
          installDate: todayISO(),
          dueDate: /^\d{4}-\d{2}-\d{2}$/.test(row[importMapping.dueDate] || '') ? row[importMapping.dueDate] : todayISO(),
          status: 'Active' as EquipmentStatus,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const result = importEquipmentBatch(items);
    pushToast({
      type: 'success',
      title: `Imported ${result.added} assets`,
      description: `${result.skipped} duplicate(s) skipped safely.`,
    });
    setImportOpen(false);
    setImportPreview(null);
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredAssets.length) setSelectedIds([]);
    else setSelectedIds(filteredAssets.map((a) => a.id));
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Customer Sites & Equipment"
        description="Asset registry and site-wise records. Administrative tracking only — no real compliance clearance."
        actions={
          <>
            {canExport && (
              <>
                <Button variant="outline" size="sm" onClick={() => handleExport('csv')}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => handleExport('xlsx')}>
                  <Download className="h-3.5 w-3.5" /> Excel
                </Button>
              </>
            )}
            {canCreate && (
              <>
                <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                  <Upload className="h-3.5 w-3.5" /> Import
                </Button>
                <Button size="sm" onClick={() => (tab === 'customers' ? setCustomerModalOpen(true) : tab === 'sites' ? setSiteModalOpen(true) : openNewAsset())}>
                  <Plus className="h-3.5 w-3.5" />
                  {tab === 'customers' ? 'Add Customer' : tab === 'sites' ? 'Add Site' : 'Register Asset'}
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'assets', label: 'Equipment Registry', count: filteredAssets.length },
            { value: 'customers', label: 'Customers', count: filteredCustomers.length },
            { value: 'sites', label: 'Sites', count: filteredSites.length },
          ]}
        />

        {tab === 'assets' && (
          <div className="flex items-center gap-1.5 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={cn('inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer', viewMode === 'table' ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-600 dark:text-zinc-400')}
            >
              <Table2 className="h-3.5 w-3.5" /> Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={cn('inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer', viewMode === 'grid' ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-600 dark:text-zinc-400')}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Grid
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by Asset ID, serial, customer, site…" className="pl-8 h-8 text-xs" />
          </div>
          {tab === 'assets' && (
            <>
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 w-auto text-xs">
                <option value="All">All Statuses</option>
                <option value="DueFilter">Due / Overdue</option>
                <option value="Active">Active</option>
                <option value="Due Soon">Due Soon</option>
                <option value="Overdue">Overdue</option>
                <option value="In Service">In Service</option>
                <option value="Held">Held</option>
                <option value="Retired">Retired</option>
              </Select>
              <Select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)} className="h-8 w-auto text-xs">
                <option value="dueDate">Sort: Due Date</option>
                <option value="assetCode">Sort: Asset ID</option>
                <option value="updatedAt">Sort: Recently Updated</option>
              </Select>
              <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">
                <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="rounded border-zinc-300 text-red-600" />
                Show archived
              </label>
            </>
          )}
        </div>

        {tab === 'assets' && selectedIds.length > 0 && canArchive && (
          <div className="mt-2.5 flex items-center justify-between rounded-lg bg-red-50 px-3 py-2 text-xs text-red-900 dark:bg-red-950/40 dark:text-red-200">
            <span><strong>{selectedIds.length}</strong> asset(s) selected</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => { bulkArchiveEquipment(selectedIds, true); setSelectedIds([]); }}>
                <Archive className="h-3.5 w-3.5" /> Archive Selected
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>Clear</Button>
            </div>
          </div>
        )}
      </Card>

      {/* ASSETS TAB */}
      {tab === 'assets' && (
        filteredAssets.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-5 w-5" />}
            title="No matching equipment assets"
            description="Adjust your branch or status filter, or register a new equipment asset record."
            action={canCreate ? <Button size="sm" onClick={() => openNewAsset()}><Plus className="h-3.5 w-3.5" /> Register Asset</Button> : undefined}
          />
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredAssets.map((asset) => {
              const bucket = getEquipmentDueBucket(asset, db.settings.dueSoonDays);
              return (
                <Card
                  key={asset.id}
                  className={cn(
                    'flex flex-col p-4 transition-all hover:shadow-sm',
                    bucket === 'overdue' && 'border-red-300 dark:border-red-900'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">{asset.assetCode}</span>
                      <p className="text-[11px] text-zinc-500">{asset.serial}</p>
                    </div>
                    <StatusBadge status={asset.status} />
                  </div>
                  <div className="mt-3 space-y-1 text-xs">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">{asset.equipmentTypeLabel}</p>
                    <p className="text-zinc-600 dark:text-zinc-400">{customerMap.get(asset.customerId)?.name}</p>
                    <p className="text-[11px] text-zinc-500">{siteMap.get(asset.siteId)?.name}</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-zinc-100 pt-2.5 text-[11px] text-zinc-500 dark:border-zinc-800">
                    <span>{asset.capacityValue} {asset.capacityUnit}</span>
                    <span className={cn(bucket === 'overdue' && 'font-semibold text-red-600')}>Due {formatDate(asset.dueDate)}</span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setDetailId(asset.id)}><Eye className="h-3.5 w-3.5" /> View</Button>
                    {canEdit && <Button variant="ghost" size="sm" onClick={() => openEditAsset(asset)}><Edit3 className="h-3.5 w-3.5" /></Button>}
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60">
                  <tr>
                    <th className="w-9 px-3 py-2.5">
                      <input type="checkbox" checked={selectedIds.length === filteredAssets.length && filteredAssets.length > 0} onChange={toggleSelectAll} aria-label="Select all" />
                    </th>
                    <th className="px-3 py-2.5">Asset ID</th>
                    <th className="px-3 py-2.5">Customer / Site</th>
                    <th className="px-3 py-2.5">Type Label</th>
                    <th className="px-3 py-2.5">Serial</th>
                    <th className="px-3 py-2.5">Capacity</th>
                    <th className="px-3 py-2.5">Due Date</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {filteredAssets.map((a) => {
                    const bucket = getEquipmentDueBucket(a, db.settings.dueSoonDays);
                    return (
                      <tr key={a.id} className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40">
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(a.id)}
                            onChange={(e) => setSelectedIds((prev) => (e.target.checked ? [...prev, a.id] : prev.filter((id) => id !== a.id)))}
                            aria-label={`Select ${a.assetCode}`}
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <button type="button" onClick={() => setDetailId(a.id)} className="font-mono font-bold text-red-600 hover:underline dark:text-red-400 cursor-pointer">
                            {a.assetCode}
                          </button>
                          <div className="text-[10px] text-zinc-400">{branchMap.get(a.branchId)?.code}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-zinc-900 dark:text-zinc-100">{customerMap.get(a.customerId)?.name || '—'}</div>
                          <div className="text-[11px] text-zinc-500">{siteMap.get(a.siteId)?.name || '—'}</div>
                        </td>
                        <td className="px-3 py-2.5 text-zinc-700 dark:text-zinc-300">{a.equipmentTypeLabel}</td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">{a.serial}</td>
                        <td className="px-3 py-2.5 text-zinc-700 dark:text-zinc-300">{a.capacityValue} {a.capacityUnit}</td>
                        <td className={cn('px-3 py-2.5 font-medium', bucket === 'overdue' && 'text-red-600 dark:text-red-400')}>
                          {formatDate(a.dueDate)}
                        </td>
                        <td className="px-3 py-2.5"><StatusBadge status={a.status} /></td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button type="button" onClick={() => setDetailId(a.id)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 cursor-pointer" title="View details"><Eye className="h-3.5 w-3.5" /></button>
                            {canEdit && <button type="button" onClick={() => openEditAsset(a)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 cursor-pointer" title="Edit"><Edit3 className="h-3.5 w-3.5" /></button>}
                            {canCreate && <button type="button" onClick={() => openNewAsset(a)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 cursor-pointer" title="Duplicate"><Copy className="h-3.5 w-3.5" /></button>}
                            {canArchive && (
                              <button type="button" onClick={() => archiveEquipment(a.id, !a.archived)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-red-600 dark:hover:bg-zinc-800 cursor-pointer" title={a.archived ? 'Restore' : 'Archive'}>
                                {a.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                              </button>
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
      )}

      {/* CUSTOMERS TAB */}
      {tab === 'customers' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60">
                <tr>
                  <th className="px-4 py-2.5">Ref Code</th>
                  <th className="px-4 py-2.5">Customer Name</th>
                  <th className="px-4 py-2.5">Branch</th>
                  <th className="px-4 py-2.5">Segment</th>
                  <th className="px-4 py-2.5">Contact Alias</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filteredCustomers.map((c) => (
                  <tr key={c.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="px-4 py-2.5 font-mono font-semibold text-zinc-700 dark:text-zinc-300">{c.refCode}</td>
                    <td className="px-4 py-2.5 font-medium text-zinc-900 dark:text-zinc-100">{c.name}</td>
                    <td className="px-4 py-2.5">{branchMap.get(c.branchId)?.code}</td>
                    <td className="px-4 py-2.5">{c.segment}</td>
                    <td className="px-4 py-2.5 text-zinc-500">{c.contactAlias}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={c.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* SITES TAB */}
      {tab === 'sites' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60">
                <tr>
                  <th className="px-4 py-2.5">Site Ref</th>
                  <th className="px-4 py-2.5">Site Name</th>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Zone</th>
                  <th className="px-4 py-2.5">Contact Alias</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filteredSites.map((s) => (
                  <tr key={s.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="px-4 py-2.5 font-mono font-semibold text-zinc-700 dark:text-zinc-300">{s.refCode}</td>
                    <td className="px-4 py-2.5 font-medium text-zinc-900 dark:text-zinc-100">{s.name}</td>
                    <td className="px-4 py-2.5">{customerMap.get(s.customerId)?.name || '—'}</td>
                    <td className="px-4 py-2.5 text-zinc-500">{s.zoneLabel}</td>
                    <td className="px-4 py-2.5 text-zinc-500">{s.siteContactAlias}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={s.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Detail Drawer */}
      <Drawer
        open={Boolean(detailAsset)}
        onClose={() => setDetailId(null)}
        title={detailAsset ? `${detailAsset.assetCode} — ${detailAsset.equipmentTypeLabel}` : ''}
        subtitle={detailAsset ? `Serial: ${detailAsset.serial} · ${siteMap.get(detailAsset.siteId)?.name || ''}` : ''}
        footer={
          detailAsset && (
            <>
              <Button variant="outline" size="sm" onClick={() => navigate(`/inspections?assetId=${detailAsset.id}&new=1`)}>
                <FileCheck2 className="h-3.5 w-3.5" /> New Inspection Doc
              </Button>
              <Button size="sm" onClick={() => navigate(`/service-records?assetId=${detailAsset.id}&new=1`)}>
                <Wrench className="h-3.5 w-3.5" /> Log Service Visit
              </Button>
            </>
          )
        }
      >
        {detailAsset && (
          <div className="space-y-5 text-xs">
            <div className="flex items-center justify-between">
              <StatusBadge status={detailAsset.status} />
              <span className="text-[11px] text-zinc-500">Demo status — not safety clearance</span>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950/50">
              <div><div className="text-[10px] text-zinc-500">Customer</div><div className="font-semibold">{customerMap.get(detailAsset.customerId)?.name}</div></div>
              <div><div className="text-[10px] text-zinc-500">Site</div><div className="font-semibold">{siteMap.get(detailAsset.siteId)?.name}</div></div>
              <div><div className="text-[10px] text-zinc-500">Capacity</div><div className="font-semibold">{detailAsset.capacityValue} {detailAsset.capacityUnit}</div></div>
              <div><div className="text-[10px] text-zinc-500">Install Date</div><div className="font-semibold">{formatDate(detailAsset.installDate)}</div></div>
              <div><div className="text-[10px] text-zinc-500">Manually Entered Due</div><div className="font-semibold text-red-600">{formatDate(detailAsset.dueDate)}</div></div>
              <div><div className="text-[10px] text-zinc-500">Branch</div><div className="font-semibold">{branchMap.get(detailAsset.branchId)?.name}</div></div>
            </div>

            <div>
              <h4 className="mb-1 font-semibold text-zinc-900 dark:text-zinc-100">Location Note</h4>
              <p className="rounded-lg border border-zinc-200 p-2.5 text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">{detailAsset.locationNote || 'No location note recorded.'}</p>
            </div>

            <div>
              <h4 className="mb-2 font-semibold text-zinc-900 dark:text-zinc-100">Linked Service Records ({detailServices.length})</h4>
              {detailServices.length === 0 ? (
                <p className="text-zinc-500">No service records logged for this asset yet.</p>
              ) : (
                <div className="space-y-2">
                  {detailServices.map((sr) => (
                    <div key={sr.id} className="flex items-center justify-between rounded-lg border border-zinc-200 p-2.5 dark:border-zinc-800">
                      <div>
                        <div className="font-mono font-bold text-zinc-900 dark:text-zinc-100">{sr.workOrderCode}</div>
                        <div className="text-[11px] text-zinc-500">{sr.serviceCategory} · {formatDate(sr.visitDate)}</div>
                      </div>
                      <StatusBadge status={sr.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="mb-2 font-semibold text-zinc-900 dark:text-zinc-100">Linked Inspection Docs ({detailInspections.length})</h4>
              {detailInspections.length === 0 ? (
                <p className="text-zinc-500">No inspection documentation yet.</p>
              ) : (
                <div className="space-y-2">
                  {detailInspections.map((doc) => (
                    <div key={doc.id} className="flex items-center justify-between rounded-lg border border-zinc-200 p-2.5 dark:border-zinc-800">
                      <div>
                        <div className="font-mono font-bold text-zinc-900 dark:text-zinc-100">{doc.docCode} ({doc.documentVersion})</div>
                        <div className="text-[11px] text-zinc-500">{doc.enteredResult}</div>
                      </div>
                      <StatusBadge status={doc.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Asset Create/Edit Modal */}
      <Modal
        open={assetModalOpen}
        onClose={() => setAssetModalOpen(false)}
        title={editingAsset ? `Edit Asset ${editingAsset.assetCode}` : 'Register Equipment Asset'}
        subtitle="Administrative registry record only — do not enter real regulated data."
        footer={
          <>
            <Button variant="outline" onClick={() => setAssetModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="asset-form">Save Asset</Button>
          </>
        }
      >
        <form id="asset-form" onSubmit={handleSaveAsset} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Asset ID" required error={formErrors.assetCode}>
            <Input value={assetForm.assetCode} onChange={(e) => setAssetForm((p) => ({ ...p, assetCode: e.target.value }))} placeholder="FSA-0113" />
          </Field>
          <Field label="Serial Reference" required error={formErrors.serial}>
            <Input value={assetForm.serial} onChange={(e) => setAssetForm((p) => ({ ...p, serial: e.target.value }))} placeholder="DEMO-ABC-24099" />
          </Field>
          <Field label="Customer" required error={formErrors.customerId}>
            <Select
              value={assetForm.customerId}
              onChange={(e) => {
                const cid = e.target.value;
                const firstSite = db.sites.find((s) => s.customerId === cid);
                setAssetForm((p) => ({ ...p, customerId: cid, siteId: firstSite?.id || '' }));
              }}
            >
              <option value="">Select customer…</option>
              {db.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Site" required error={formErrors.siteId}>
            <Select value={assetForm.siteId} onChange={(e) => setAssetForm((p) => ({ ...p, siteId: e.target.value }))}>
              <option value="">Select site…</option>
              {db.sites.filter((s) => !assetForm.customerId || s.customerId === assetForm.customerId).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Equipment Type Label" required error={formErrors.equipmentTypeLabel}>
            <Select value={assetForm.equipmentTypeLabel} onChange={(e) => setAssetForm((p) => ({ ...p, equipmentTypeLabel: e.target.value }))}>
              {db.settings.equipmentTypes.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Capacity" required error={formErrors.capacityValue}>
              <Input type="number" step="0.5" min="0.1" value={assetForm.capacityValue} onChange={(e) => setAssetForm((p) => ({ ...p, capacityValue: Number(e.target.value) }))} />
            </Field>
            <Field label="Unit" required error={formErrors.capacityUnit}>
              <Select value={assetForm.capacityUnit} onChange={(e) => setAssetForm((p) => ({ ...p, capacityUnit: e.target.value }))}>
                <option value="kg">kg</option>
                <option value="L">L</option>
                <option value="m">m</option>
                <option value="unit">unit</option>
              </Select>
            </Field>
          </div>
          <Field label="Install Date" required error={formErrors.installDate}>
            <Input type="date" value={assetForm.installDate} onChange={(e) => setAssetForm((p) => ({ ...p, installDate: e.target.value }))} />
          </Field>
          <Field label="Manually Entered Due Date" required error={formErrors.dueDate}>
            <Input type="date" value={assetForm.dueDate} onChange={(e) => setAssetForm((p) => ({ ...p, dueDate: e.target.value }))} />
          </Field>
          <Field label="Status" required>
            <Select value={assetForm.status} onChange={(e) => setAssetForm((p) => ({ ...p, status: e.target.value as EquipmentStatus }))}>
              <option value="Active">Active</option>
              <option value="Due Soon">Due Soon</option>
              <option value="Overdue">Overdue</option>
              <option value="In Service">In Service</option>
              <option value="Held">Held</option>
              <option value="Retired">Retired</option>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Location Note" error={formErrors.locationNote}>
              <Textarea rows={2} value={assetForm.locationNote} onChange={(e) => setAssetForm((p) => ({ ...p, locationNote: e.target.value }))} placeholder="Floor, corridor, pillar or bay label…" />
            </Field>
          </div>
        </form>
      </Modal>

      {/* Customer Modal */}
      <Modal
        open={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        title="Add Fictional Customer"
        footer={
          <>
            <Button variant="outline" onClick={() => setCustomerModalOpen(false)}>Cancel</Button>
            <Button
              onClick={() => {
                if (!customerForm.name.trim()) return pushToast({ type: 'error', title: 'Customer name is required' });
                saveCustomer(customerForm);
                setCustomerModalOpen(false);
                pushToast({ type: 'success', title: 'Customer added locally' });
              }}
            >
              Save Customer
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Customer Name" required><Input value={customerForm.name} onChange={(e) => setCustomerForm((p) => ({ ...p, name: e.target.value }))} /></Field>
          <Field label="Branch"><Select value={customerForm.branchId} onChange={(e) => setCustomerForm((p) => ({ ...p, branchId: e.target.value }))}>{db.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
          <Field label="Segment"><Input value={customerForm.segment} onChange={(e) => setCustomerForm((p) => ({ ...p, segment: e.target.value }))} /></Field>
          <Field label="Contact Alias"><Input value={customerForm.contactAlias} onChange={(e) => setCustomerForm((p) => ({ ...p, contactAlias: e.target.value }))} placeholder="Facility Desk" /></Field>
          <Field label="Demo Email Placeholder"><Input value={customerForm.emailPlaceholder} onChange={(e) => setCustomerForm((p) => ({ ...p, emailPlaceholder: e.target.value }))} placeholder="desk@example.invalid" /></Field>
          <Field label="GSTIN Demo Placeholder"><Input value={customerForm.gstinDemoPlaceholder} onChange={(e) => setCustomerForm((p) => ({ ...p, gstinDemoPlaceholder: e.target.value }))} placeholder="33AAX0000D1Z0 (DEMO)" /></Field>
        </div>
      </Modal>

      {/* Site Modal */}
      <Modal
        open={siteModalOpen}
        onClose={() => setSiteModalOpen(false)}
        title="Add Customer Site"
        footer={
          <>
            <Button variant="outline" onClick={() => setSiteModalOpen(false)}>Cancel</Button>
            <Button
              onClick={() => {
                if (!siteForm.name.trim() || !siteForm.customerId) return pushToast({ type: 'error', title: 'Site name and customer are required' });
                const cust = customerMap.get(siteForm.customerId);
                saveSite({ ...siteForm, branchId: cust?.branchId || siteForm.branchId });
                setSiteModalOpen(false);
                pushToast({ type: 'success', title: 'Site added locally' });
              }}
            >
              Save Site
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Customer" required>
            <Select value={siteForm.customerId} onChange={(e) => setSiteForm((p) => ({ ...p, customerId: e.target.value }))}>
              <option value="">Select customer…</option>
              {db.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Site Name" required><Input value={siteForm.name} onChange={(e) => setSiteForm((p) => ({ ...p, name: e.target.value }))} /></Field>
          <Field label="Zone Label"><Input value={siteForm.zoneLabel} onChange={(e) => setSiteForm((p) => ({ ...p, zoneLabel: e.target.value }))} /></Field>
          <Field label="Site Contact Alias"><Input value={siteForm.siteContactAlias} onChange={(e) => setSiteForm((p) => ({ ...p, siteContactAlias: e.target.value }))} /></Field>
          <div className="sm:col-span-2"><Field label="Address Label"><Input value={siteForm.addressLabel} onChange={(e) => setSiteForm((p) => ({ ...p, addressLabel: e.target.value }))} /></Field></div>
        </div>
      </Modal>

      {/* CSV/Excel Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => { setImportOpen(false); setImportPreview(null); }}
        title="Import Equipment (CSV / Excel)"
        subtitle="Preview columns and skip duplicate Asset IDs safely."
        footer={
          <>
            <Button variant="outline" onClick={() => { setImportOpen(false); setImportPreview(null); }}>Cancel</Button>
            <Button disabled={!importPreview || importPreview.rows.length === 0} onClick={commitImport}>Import Rows</Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <input
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={(e) => e.target.files?.[0] && handleFileImport(e.target.files[0])}
            className="block w-full rounded-lg border border-dashed border-zinc-300 p-4 text-xs dark:border-zinc-700"
          />
          {importPreview && (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(['assetCode', 'serial', 'equipmentTypeLabel', 'capacityValue', 'dueDate'] as const).map((field) => (
                  <Field key={field} label={`Map → ${field}`}>
                    <Select value={importMapping[field] || ''} onChange={(e) => setImportMapping((p) => ({ ...p, [field]: e.target.value }))}>
                      <option value="">(skip)</option>
                      {importPreview.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </Select>
                  </Field>
                ))}
              </div>
              <p className="text-zinc-500">Found <strong>{importPreview.rows.length}</strong> row(s). Showing first 5:</p>
              <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-zinc-50 dark:bg-zinc-950">
                    <tr>{importPreview.headers.map((h) => <th key={h} className="px-2 py-1.5 font-semibold">{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {importPreview.rows.slice(0, 5).map((r, idx) => (
                      <tr key={idx}>{importPreview.headers.map((h) => <td key={h} className="px-2 py-1.5">{r[h]}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
