import { useState } from 'react';
import {
  Save,
  Download,
  Upload,
  RotateCcw,
  Sun,
  Moon,
  ShieldCheck,
  Building2,
} from 'lucide-react';
import { PERMISSIONS_MATRIX, ROLE_DEFINITIONS } from '../../domain/permissions';
import type { ModuleKey } from '../../domain/types';
import { useAppStore } from '../../store/useAppStore';
import { downloadJSON } from '../../utils/format';
import { BrandLogo } from '../../components/ui/BrandLogo';
import {
  Button,
  Card,
  ConfirmDialog,
  Field,
  Input,
  PageHeader,
  Tabs,
  Textarea,
} from '../../components/ui/primitives';

const MODULE_LABELS: Record<ModuleKey, string> = {
  dashboard: 'Dashboard',
  sites_equipment: 'Sites & Equipment',
  contracts: 'Contracts',
  service_records: 'Service & Refills',
  inspections: 'Inspections',
  inventory: 'Inventory',
  billing: 'Billing',
  assistant: 'Assistant',
  communications: 'Comms',
  reports: 'Reports',
  settings: 'Settings',
};

export function SettingsPage() {
  const { db, updateSettings, restoreBackup, resetDemoData, toggleTheme, pushToast } = useAppStore();
  const [tab, setTab] = useState<'brand' | 'roles' | 'templates' | 'data'>('brand');
  const [resetOpen, setResetOpen] = useState(false);

  const [brand, setBrand] = useState({
    companyName: db.settings.companyName,
    addressLabel: db.settings.addressLabel,
    gstinDemoPlaceholder: db.settings.gstinDemoPlaceholder,
    defaultTaxLabel: db.settings.defaultTaxLabel,
    defaultTaxRatePercent: db.settings.defaultTaxRatePercent,
    dueSoonDays: db.settings.dueSoonDays,
    workingHours: db.settings.workingHours,
    printFooterNote: db.settings.printFooterNote,
  });

  const [templates, setTemplates] = useState(db.settings.notificationTemplates);

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      restoreBackup(parsed);
    } catch {
      pushToast({ type: 'error', title: 'Invalid JSON file', description: 'Existing data was kept untouched.' });
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Settings & Data"
        description="Configure local brand profile, policies, templates, demo roles matrix, backup/restore and appearance."
        actions={
          <Button variant="outline" size="sm" onClick={toggleTheme}>
            {db.settings.theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {db.settings.theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          </Button>
        }
      />

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'brand', label: 'Company & Policies' },
          { value: 'roles', label: 'Demo Roles Matrix' },
          { value: 'templates', label: 'Notification Templates' },
          { value: 'data', label: 'Backup, Restore & Reset' },
        ]}
      />

      {tab === 'brand' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Product / Company Name">
                <Input value={brand.companyName} onChange={(e) => setBrand((p) => ({ ...p, companyName: e.target.value }))} />
              </Field>
              <Field label="GSTIN Demo Placeholder">
                <Input value={brand.gstinDemoPlaceholder} onChange={(e) => setBrand((p) => ({ ...p, gstinDemoPlaceholder: e.target.value }))} />
              </Field>
              <Field label="Default Tax Label">
                <Input value={brand.defaultTaxLabel} onChange={(e) => setBrand((p) => ({ ...p, defaultTaxLabel: e.target.value }))} />
              </Field>
              <Field label="Default Tax Rate (%)">
                <Input type="number" min="0" max="50" value={brand.defaultTaxRatePercent} onChange={(e) => setBrand((p) => ({ ...p, defaultTaxRatePercent: Number(e.target.value) }))} />
              </Field>
              <Field label="Due Soon Threshold (days)">
                <Input type="number" min="1" max="180" value={brand.dueSoonDays} onChange={(e) => setBrand((p) => ({ ...p, dueSoonDays: Number(e.target.value) }))} />
              </Field>
              <Field label="Working Hours">
                <Input value={brand.workingHours} onChange={(e) => setBrand((p) => ({ ...p, workingHours: e.target.value }))} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Address Label (reflected on prints)">
                  <Input value={brand.addressLabel} onChange={(e) => setBrand((p) => ({ ...p, addressLabel: e.target.value }))} />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Print Footer Disclaimer">
                  <Textarea rows={2} value={brand.printFooterNote} onChange={(e) => setBrand((p) => ({ ...p, printFooterNote: e.target.value }))} />
                </Field>
              </div>
            </div>
            <div className="flex justify-end">
              <Button onClick={() => updateSettings(brand)}><Save className="h-3.5 w-3.5" /> Save Configuration</Button>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-3">
              <BrandLogo size="lg" />
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{db.settings.companyName}</h3>
                <p className="text-[11px] text-zinc-500">Powered by Legendary One</p>
              </div>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">{db.settings.tagline}</p>
            <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800 space-y-1.5 text-xs">
              <div className="flex items-center gap-2 font-semibold"><Building2 className="h-3.5 w-3.5 text-red-600" /> Configured Branches ({db.branches.length})</div>
              {db.branches.map((b) => (
                <div key={b.id} className="rounded-lg bg-zinc-50 px-2.5 py-1.5 text-[11px] dark:bg-zinc-950/50">
                  <strong>{b.code}</strong> — {b.name}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'roles' && (
        <Card className="p-4 space-y-3">
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span><strong>Demo roles — not secure authentication.</strong> Client-side permission matrix for demonstration only.</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-[11px]">
              <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950/60">
                <tr>
                  <th className="px-3 py-2 font-semibold">Role</th>
                  {(Object.keys(MODULE_LABELS) as ModuleKey[]).map((m) => (
                    <th key={m} className="px-2 py-2 font-semibold">{MODULE_LABELS[m]}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {ROLE_DEFINITIONS.map((role) => (
                  <tr key={role.id}>
                    <td className="px-3 py-2 font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">{role.shortLabel}</td>
                    {(Object.keys(MODULE_LABELS) as ModuleKey[]).map((m) => {
                      const perms = PERMISSIONS_MATRIX[role.id][m] || [];
                      return (
                        <td key={m} className="px-2 py-2">
                          {perms.length === 0 ? (
                            <span className="text-zinc-300 dark:text-zinc-700">—</span>
                          ) : (
                            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                              {perms.length >= 7 ? 'Full' : perms.join(', ')}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'templates' && (
        <Card className="p-5 space-y-4">
          <Field label="Service Due Template">
            <Textarea rows={2} value={templates.serviceDue} onChange={(e) => setTemplates((p) => ({ ...p, serviceDue: e.target.value }))} />
          </Field>
          <Field label="Contract Renewal Template">
            <Textarea rows={2} value={templates.renewal} onChange={(e) => setTemplates((p) => ({ ...p, renewal: e.target.value }))} />
          </Field>
          <Field label="Invoice Demo Template">
            <Textarea rows={2} value={templates.invoice} onChange={(e) => setTemplates((p) => ({ ...p, invoice: e.target.value }))} />
          </Field>
          <Field label="Inspection Ready Template">
            <Textarea rows={2} value={templates.inspectionReady} onChange={(e) => setTemplates((p) => ({ ...p, inspectionReady: e.target.value }))} />
          </Field>
          <div className="flex justify-end">
            <Button onClick={() => updateSettings({ notificationTemplates: templates })}><Save className="h-3.5 w-3.5" /> Save Templates</Button>
          </div>
        </Card>
      )}

      {tab === 'data' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-semibold">JSON Backup &amp; Validated Restore</h3>
            <p className="text-xs text-zinc-500">All data is stored locally in your browser. Local storage is not production-grade security.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => { downloadJSON('leo-firesafe-backup.json', db); pushToast({ type: 'success', title: 'Backup JSON downloaded' }); }}>
                <Download className="h-3.5 w-3.5" /> Export Backup JSON
              </Button>
              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
                <Upload className="h-3.5 w-3.5" /> Restore JSON
                <input type="file" accept=".json" className="hidden" onChange={(e) => e.target.files?.[0] && handleImportJson(e.target.files[0])} />
              </label>
            </div>
          </Card>

          <Card className="p-5 space-y-3 border-red-200 dark:border-red-900/60">
            <h3 className="text-sm font-semibold text-red-700 dark:text-red-400">Reset Demo Data</h3>
            <p className="text-xs text-zinc-500">Restores the initial fictional Tamil Nadu dataset and discards local edits in this browser.</p>
            <Button variant="danger" size="sm" onClick={() => setResetOpen(true)}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset Demo Data
            </Button>
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={resetOpen}
        title="Reset all demo data?"
        message="This will replace all locally saved assets, contracts, service records, inspection documents, inventory movements, invoices and settings with the original seed dataset."
        confirmLabel="Yes, Reset Demo Data"
        danger
        onConfirm={() => {
          resetDemoData();
          setResetOpen(false);
        }}
        onCancel={() => setResetOpen(false)}
      />
    </div>
  );
}
