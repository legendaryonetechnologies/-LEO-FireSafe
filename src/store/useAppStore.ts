import { create } from 'zustand';
import { localStorageRepository } from '../data/repository';
import {
  calculateInvoiceTotals,
  deriveStockStatus,
  getAvailableStock,
} from '../domain/calculations';
import { getRoleDefinition } from '../domain/permissions';
import type {
  AppSettings,
  AuditLogEntry,
  Branch,
  CommunicationDraft,
  Customer,
  DatabaseState,
  EquipmentAsset,
  InspectionDocument,
  InspectionStatus,
  InventoryItem,
  Invoice,
  InvoiceLineItem,
  LocalPayment,
  ModuleKey,
  RoleId,
  ServiceContract,
  ServiceRecord,
  Site,
  StockMovementType,
  ToastItem,
} from '../domain/types';
import { nextRefCode, nowISO, roundMoney, uid } from '../utils/format';

interface SessionPrefs {
  activeRole: RoleId;
  activeBranchId: string; // 'all' or branch id
  sidebarCollapsed: boolean;
}

const PREFS_KEY = 'leo_firesafe_prefs_v1';

function loadPrefs(): SessionPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SessionPrefs>;
      return {
        activeRole: parsed.activeRole ?? 'super_admin',
        activeBranchId: parsed.activeBranchId ?? 'all',
        sidebarCollapsed: parsed.sidebarCollapsed ?? false,
      };
    }
  } catch {
    // ignore
  }
  return { activeRole: 'super_admin', activeBranchId: 'all', sidebarCollapsed: false };
}

function savePrefs(prefs: SessionPrefs) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

function applyTheme(theme: 'light' | 'dark') {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }
}

function makeAudit(
  role: RoleId,
  branchId: string,
  module: ModuleKey,
  entityRef: string,
  action: string,
  details: string
): AuditLogEntry {
  const def = getRoleDefinition(role);
  return {
    id: uid('log'),
    timestamp: nowISO(),
    branchId,
    actorRole: role,
    actorName: def.actorName,
    module,
    entityRef,
    action,
    details,
  };
}

export interface AppStore {
  db: DatabaseState;
  activeRole: RoleId;
  activeBranchId: string;
  sidebarCollapsed: boolean;
  globalSearch: string;
  toasts: ToastItem[];

  // UI/Session
  setActiveRole: (role: RoleId) => void;
  setActiveBranchId: (branchId: string) => void;
  toggleSidebar: () => void;
  setGlobalSearch: (q: string) => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  toggleTheme: () => void;

  // Settings / Branches / Backup
  updateSettings: (patch: Partial<AppSettings>) => void;
  addBranch: (branch: Omit<Branch, 'id'>) => { ok: boolean; error?: string };
  updateBranch: (id: string, patch: Partial<Branch>) => void;
  restoreBackup: (raw: unknown) => { ok: boolean; error?: string };
  resetDemoData: () => void;

  // Module 01: Customers, Sites & Equipment
  saveCustomer: (data: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => { ok: boolean; id?: string; error?: string };
  saveSite: (data: Omit<Site, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => { ok: boolean; id?: string; error?: string };
  saveEquipment: (data: Omit<EquipmentAsset, 'id' | 'createdAt' | 'updatedAt' | 'archived'> & { id?: string; archived?: boolean }) => { ok: boolean; id?: string; error?: string };
  archiveEquipment: (id: string, archived: boolean) => void;
  bulkArchiveEquipment: (ids: string[], archived: boolean) => void;
  importEquipmentBatch: (items: Array<Omit<EquipmentAsset, 'id' | 'createdAt' | 'updatedAt' | 'archived'>>) => { added: number; skipped: number };

  // Module 02: Contracts
  saveContract: (data: Omit<ServiceContract, 'id' | 'createdAt' | 'updatedAt' | 'archived'> & { id?: string; archived?: boolean }) => { ok: boolean; id?: string; error?: string };
  archiveContract: (id: string, archived: boolean) => void;

  // Module 03: Service & Refill Records
  saveServiceRecord: (data: Omit<ServiceRecord, 'id' | 'createdAt' | 'updatedAt' | 'archived'> & { id?: string; archived?: boolean }) => { ok: boolean; id?: string; error?: string };
  transitionServiceRecord: (id: string, status: ServiceRecord['status'], note?: string) => void;
  archiveServiceRecord: (id: string, archived: boolean) => void;

  // Module 04: Inspection Documentation
  saveInspection: (data: Omit<InspectionDocument, 'id' | 'createdAt' | 'updatedAt' | 'archived' | 'versionHistory'> & { id?: string; archived?: boolean; versionSummary?: string }) => { ok: boolean; id?: string; error?: string };
  reviewInspection: (id: string, status: InspectionStatus, note: string) => void;
  archiveInspection: (id: string, archived: boolean) => void;

  // Module 05: Inventory & Workshop
  saveInventoryItem: (data: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt' | 'archived' | 'status'> & { id?: string; archived?: boolean }) => { ok: boolean; id?: string; error?: string };
  recordStockMovement: (params: {
    itemId: string;
    type: StockMovementType;
    quantity: number;
    linkedJobRef?: string;
    note: string;
  }) => { ok: boolean; error?: string };
  archiveInventoryItem: (id: string, archived: boolean) => void;

  // Module 06: Billing & Renewals
  saveInvoice: (params: {
    id?: string;
    invoiceCode?: string;
    docType: 'Invoice' | 'Quote';
    branchId: string;
    customerId: string;
    siteId?: string;
    visitRef?: string;
    contractId?: string;
    lineItems: InvoiceLineItem[];
    taxLabel: string;
    taxRatePercent: number;
    extraCharges: number;
    issueDate: string;
    dueDate: string;
    renewalTaskDate?: string;
    status: Invoice['status'];
    notes: string;
  }) => { ok: boolean; id?: string; error?: string };
  recordInvoicePayment: (invoiceId: string, payment: Omit<LocalPayment, 'id' | 'refCode' | 'recordedBy'>) => { ok: boolean; error?: string };
  updateInvoiceStatus: (invoiceId: string, status: Invoice['status'], reason?: string) => void;
  archiveInvoice: (id: string, archived: boolean) => void;

  // Communications
  saveCommunication: (data: Omit<CommunicationDraft, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => { ok: boolean; id?: string };
  updateCommunicationStatus: (id: string, status: CommunicationDraft['status']) => void;
}

const initialDb = localStorageRepository.load();
const initialPrefs = loadPrefs();
applyTheme(initialDb.settings.theme);

export const useAppStore = create<AppStore>((set, get) => {
  const commit = (nextDb: DatabaseState) => {
    localStorageRepository.save(nextDb);
    set({ db: nextDb });
  };

  return {
    db: initialDb,
    activeRole: initialPrefs.activeRole,
    activeBranchId: initialPrefs.activeBranchId,
    sidebarCollapsed: initialPrefs.sidebarCollapsed,
    globalSearch: '',
    toasts: [],

    setActiveRole: (role) => {
      const next: SessionPrefs = {
        activeRole: role,
        activeBranchId: get().activeBranchId,
        sidebarCollapsed: get().sidebarCollapsed,
      };
      savePrefs(next);
      set({ activeRole: role });
      const def = getRoleDefinition(role);
      get().pushToast({
        type: 'info',
        title: `Switched demo role to ${def.shortLabel}`,
        description: 'Demo roles only — not secure authentication.',
      });
    },

    setActiveBranchId: (branchId) => {
      const next: SessionPrefs = {
        activeRole: get().activeRole,
        activeBranchId: branchId,
        sidebarCollapsed: get().sidebarCollapsed,
      };
      savePrefs(next);
      set({ activeBranchId: branchId });
    },

    toggleSidebar: () => {
      const collapsed = !get().sidebarCollapsed;
      savePrefs({
        activeRole: get().activeRole,
        activeBranchId: get().activeBranchId,
        sidebarCollapsed: collapsed,
      });
      set({ sidebarCollapsed: collapsed });
    },

    setGlobalSearch: (q) => set({ globalSearch: q }),

    pushToast: (toast) => {
      const id = uid('toast');
      set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
      window.setTimeout(() => {
        get().dismissToast(id);
      }, 4200);
    },

    dismissToast: (id) => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },

    toggleTheme: () => {
      const current = get().db.settings.theme;
      const nextTheme = current === 'light' ? 'dark' : 'light';
      get().updateSettings({ theme: nextTheme });
    },

    updateSettings: (patch) => {
      const { db, activeRole } = get();
      const nextSettings: AppSettings = {
        ...db.settings,
        ...patch,
        numberPrefixes: {
          ...db.settings.numberPrefixes,
          ...(patch.numberPrefixes ?? {}),
        },
        notificationTemplates: {
          ...db.settings.notificationTemplates,
          ...(patch.notificationTemplates ?? {}),
        },
      };
      applyTheme(nextSettings.theme);
      commit({
        ...db,
        settings: nextSettings,
        auditLogs: [
          makeAudit(activeRole, 'br-chn', 'settings', 'SETTINGS', 'Updated Settings', `Updated configuration (${Object.keys(patch).join(', ')}).`),
          ...db.auditLogs,
        ],
      });
      get().pushToast({ type: 'success', title: 'Settings saved locally' });
    },

    addBranch: (branch) => {
      const { db, activeRole } = get();
      if (db.branches.some((b) => b.code.toLowerCase() === branch.code.trim().toLowerCase())) {
        return { ok: false, error: 'Branch code already exists.' };
      }
      const newBranch: Branch = { ...branch, id: uid('br') };
      commit({
        ...db,
        branches: [...db.branches, newBranch],
        auditLogs: [
          makeAudit(activeRole, newBranch.id, 'settings', newBranch.code, 'Created Branch', `Added branch ${newBranch.name}.`),
          ...db.auditLogs,
        ],
      });
      return { ok: true };
    },

    updateBranch: (id, patch) => {
      const { db, activeRole } = get();
      commit({
        ...db,
        branches: db.branches.map((b) => (b.id === id ? { ...b, ...patch } : b)),
        auditLogs: [
          makeAudit(activeRole, id, 'settings', id, 'Updated Branch', 'Updated branch configuration.'),
          ...db.auditLogs,
        ],
      });
    },

    restoreBackup: (raw) => {
      const result = localStorageRepository.importSnapshot(raw);
      if (!result.ok) {
        get().pushToast({ type: 'error', title: 'Restore failed', description: result.error });
        return { ok: false, error: result.error };
      }
      applyTheme(result.state.settings.theme);
      set({ db: result.state });
      get().pushToast({ type: 'success', title: 'Backup restored successfully' });
      return { ok: true };
    },

    resetDemoData: () => {
      const fresh = localStorageRepository.reset();
      applyTheme(fresh.settings.theme);
      set({ db: fresh, activeBranchId: 'all' });
      get().pushToast({ type: 'info', title: 'Demo data reset to initial seed' });
    },

    // ---- Module 01 ----
    saveCustomer: (data) => {
      const { db, activeRole } = get();
      const ts = nowISO();
      if (data.id) {
        commit({
          ...db,
          customers: db.customers.map((c) => (c.id === data.id ? { ...c, ...data, updatedAt: ts } : c)),
          auditLogs: [makeAudit(activeRole, data.branchId, 'sites_equipment', data.refCode, 'Updated Customer', `Updated ${data.name}.`), ...db.auditLogs],
        });
        return { ok: true, id: data.id };
      }
      const id = uid('cust');
      const refCode = data.refCode || nextRefCode('CUS', db.customers.map((c) => c.refCode));
      commit({
        ...db,
        customers: [{ ...data, id, refCode, createdAt: ts, updatedAt: ts }, ...db.customers],
        auditLogs: [makeAudit(activeRole, data.branchId, 'sites_equipment', refCode, 'Created Customer', `Added customer ${data.name}.`), ...db.auditLogs],
      });
      return { ok: true, id };
    },

    saveSite: (data) => {
      const { db, activeRole } = get();
      const ts = nowISO();
      if (data.id) {
        commit({
          ...db,
          sites: db.sites.map((s) => (s.id === data.id ? { ...s, ...data, updatedAt: ts } : s)),
          auditLogs: [makeAudit(activeRole, data.branchId, 'sites_equipment', data.refCode, 'Updated Site', `Updated site ${data.name}.`), ...db.auditLogs],
        });
        return { ok: true, id: data.id };
      }
      const id = uid('site');
      const refCode = data.refCode || nextRefCode('SIT', db.sites.map((s) => s.refCode));
      commit({
        ...db,
        sites: [{ ...data, id, refCode, createdAt: ts, updatedAt: ts }, ...db.sites],
        auditLogs: [makeAudit(activeRole, data.branchId, 'sites_equipment', refCode, 'Created Site', `Added site ${data.name}.`), ...db.auditLogs],
      });
      return { ok: true, id };
    },

    saveEquipment: (data) => {
      const { db, activeRole } = get();
      const duplicate = db.equipment.find(
        (e) => e.assetCode.toLowerCase() === data.assetCode.trim().toLowerCase() && e.id !== data.id
      );
      if (duplicate) {
        return { ok: false, error: `Asset ID "${data.assetCode}" already exists.` };
      }
      const ts = nowISO();
      if (data.id) {
        commit({
          ...db,
          equipment: db.equipment.map((e) => (e.id === data.id ? { ...e, ...data, updatedAt: ts } : e)),
          auditLogs: [makeAudit(activeRole, data.branchId, 'sites_equipment', data.assetCode, 'Updated Asset', `Updated ${data.equipmentTypeLabel} (${data.serial}).`), ...db.auditLogs],
        });
        get().pushToast({ type: 'success', title: `Asset ${data.assetCode} updated` });
        return { ok: true, id: data.id };
      }
      const id = uid('eq');
      const created: EquipmentAsset = {
        ...data,
        id,
        archived: false,
        createdAt: ts,
        updatedAt: ts,
      };
      commit({
        ...db,
        equipment: [created, ...db.equipment],
        auditLogs: [makeAudit(activeRole, data.branchId, 'sites_equipment', data.assetCode, 'Registered Asset', `Registered ${data.equipmentTypeLabel} (${data.serial}).`), ...db.auditLogs],
      });
      get().pushToast({ type: 'success', title: `Asset ${data.assetCode} registered` });
      return { ok: true, id };
    },

    archiveEquipment: (id, archived) => {
      const { db, activeRole } = get();
      const target = db.equipment.find((e) => e.id === id);
      if (!target) return;
      commit({
        ...db,
        equipment: db.equipment.map((e) => (e.id === id ? { ...e, archived, status: archived ? 'Archived' : 'Active', updatedAt: nowISO() } : e)),
        auditLogs: [makeAudit(activeRole, target.branchId, 'sites_equipment', target.assetCode, archived ? 'Archived Asset' : 'Restored Asset', `${archived ? 'Archived' : 'Restored'} ${target.assetCode}.`), ...db.auditLogs],
      });
      get().pushToast({ type: 'info', title: `Asset ${target.assetCode} ${archived ? 'archived' : 'restored'}` });
    },

    bulkArchiveEquipment: (ids, archived) => {
      const { db, activeRole } = get();
      const idSet = new Set(ids);
      commit({
        ...db,
        equipment: db.equipment.map((e) =>
          idSet.has(e.id) ? { ...e, archived, status: archived ? 'Archived' : 'Active', updatedAt: nowISO() } : e
        ),
        auditLogs: [makeAudit(activeRole, 'br-chn', 'sites_equipment', `${ids.length} assets`, archived ? 'Bulk Archive' : 'Bulk Restore', `Updated ${ids.length} equipment records.`), ...db.auditLogs],
      });
      get().pushToast({ type: 'success', title: `${ids.length} asset(s) ${archived ? 'archived' : 'restored'}` });
    },

    importEquipmentBatch: (items) => {
      const { db, activeRole } = get();
      const existingCodes = new Set(db.equipment.map((e) => e.assetCode.toLowerCase()));
      const ts = nowISO();
      const addedList: EquipmentAsset[] = [];
      let skipped = 0;
      for (const item of items) {
        if (existingCodes.has(item.assetCode.toLowerCase())) {
          skipped += 1;
          continue;
        }
        existingCodes.add(item.assetCode.toLowerCase());
        addedList.push({ ...item, id: uid('eq'), archived: false, createdAt: ts, updatedAt: ts });
      }
      if (addedList.length > 0) {
        commit({
          ...db,
          equipment: [...addedList, ...db.equipment],
          auditLogs: [makeAudit(activeRole, 'br-chn', 'sites_equipment', 'CSV IMPORT', 'Imported Assets', `Imported ${addedList.length} assets (${skipped} duplicates skipped).`), ...db.auditLogs],
        });
      }
      return { added: addedList.length, skipped };
    },

    // ---- Module 02 ----
    saveContract: (data) => {
      const { db, activeRole } = get();
      const duplicate = db.contracts.find(
        (c) => c.agreementCode.toLowerCase() === data.agreementCode.trim().toLowerCase() && c.id !== data.id
      );
      if (duplicate) {
        return { ok: false, error: `Agreement ID "${data.agreementCode}" already exists.` };
      }
      const ts = nowISO();
      if (data.id) {
        commit({
          ...db,
          contracts: db.contracts.map((c) => (c.id === data.id ? { ...c, ...data, updatedAt: ts } : c)),
          auditLogs: [makeAudit(activeRole, data.branchId, 'contracts', data.agreementCode, 'Updated Contract', `Updated agreement ${data.agreementCode}.`), ...db.auditLogs],
        });
        get().pushToast({ type: 'success', title: `Contract ${data.agreementCode} updated` });
        return { ok: true, id: data.id };
      }
      const id = uid('con');
      const created: ServiceContract = { ...data, id, archived: false, createdAt: ts, updatedAt: ts };
      commit({
        ...db,
        contracts: [created, ...db.contracts],
        auditLogs: [makeAudit(activeRole, data.branchId, 'contracts', data.agreementCode, 'Created Contract', `Created agreement ${data.agreementCode} (${data.serviceFrequency}).`), ...db.auditLogs],
      });
      get().pushToast({ type: 'success', title: `Contract ${data.agreementCode} created` });
      return { ok: true, id };
    },

    archiveContract: (id, archived) => {
      const { db, activeRole } = get();
      const target = db.contracts.find((c) => c.id === id);
      if (!target) return;
      commit({
        ...db,
        contracts: db.contracts.map((c) => (c.id === id ? { ...c, archived, status: archived ? 'Archived' : 'Active', updatedAt: nowISO() } : c)),
        auditLogs: [makeAudit(activeRole, target.branchId, 'contracts', target.agreementCode, archived ? 'Archived Contract' : 'Restored Contract', `${archived ? 'Archived' : 'Restored'} ${target.agreementCode}.`), ...db.auditLogs],
      });
      get().pushToast({ type: 'info', title: `Contract ${target.agreementCode} ${archived ? 'archived' : 'restored'}` });
    },

    // ---- Module 03 ----
    saveServiceRecord: (data) => {
      const { db, activeRole } = get();
      const duplicate = db.serviceRecords.find(
        (s) => s.workOrderCode.toLowerCase() === data.workOrderCode.trim().toLowerCase() && s.id !== data.id
      );
      if (duplicate) {
        return { ok: false, error: `Work Order "${data.workOrderCode}" already exists.` };
      }
      const ts = nowISO();
      // Atomic side-effect: update linked asset due date when service record is Completed
      const updatedEquipment = db.equipment.map((eq) => {
        if (eq.id !== data.assetId) return eq;
        if (data.status === 'Completed') {
          return { ...eq, dueDate: data.nextDueDate, status: 'Active' as const, updatedAt: ts };
        }
        if (data.status === 'In Progress') {
          return { ...eq, status: 'In Service' as const, updatedAt: ts };
        }
        return eq;
      });

      if (data.id) {
        commit({
          ...db,
          equipment: updatedEquipment,
          serviceRecords: db.serviceRecords.map((s) => (s.id === data.id ? { ...s, ...data, updatedAt: ts } : s)),
          auditLogs: [makeAudit(activeRole, data.branchId, 'service_records', data.workOrderCode, 'Updated Service Record', `Updated ${data.workOrderCode} (${data.status}).`), ...db.auditLogs],
        });
        get().pushToast({ type: 'success', title: `Service record ${data.workOrderCode} updated` });
        return { ok: true, id: data.id };
      }
      const id = uid('sr');
      const created: ServiceRecord = { ...data, id, archived: false, createdAt: ts, updatedAt: ts };
      commit({
        ...db,
        equipment: updatedEquipment,
        serviceRecords: [created, ...db.serviceRecords],
        auditLogs: [makeAudit(activeRole, data.branchId, 'service_records', data.workOrderCode, 'Logged Service Visit', `Logged ${data.serviceCategory} for asset.`), ...db.auditLogs],
      });
      get().pushToast({ type: 'success', title: `Work order ${data.workOrderCode} logged` });
      return { ok: true, id };
    },

    transitionServiceRecord: (id, status, note) => {
      const { db, activeRole } = get();
      const target = db.serviceRecords.find((s) => s.id === id);
      if (!target) return;
      const ts = nowISO();
      const updatedEquipment = db.equipment.map((eq) => {
        if (eq.id !== target.assetId) return eq;
        if (status === 'Completed') {
          return { ...eq, dueDate: target.nextDueDate, status: 'Active' as const, updatedAt: ts };
        }
        if (status === 'In Progress') {
          return { ...eq, status: 'In Service' as const, updatedAt: ts };
        }
        if (status === 'Held') {
          return { ...eq, status: 'Held' as const, updatedAt: ts };
        }
        return eq;
      });
      commit({
        ...db,
        equipment: updatedEquipment,
        serviceRecords: db.serviceRecords.map((s) =>
          s.id === id ? { ...s, status, notes: note ? `${s.notes}\n[${status}] ${note}`.trim() : s.notes, updatedAt: ts } : s
        ),
        auditLogs: [makeAudit(activeRole, target.branchId, 'service_records', target.workOrderCode, `Status → ${status}`, note || `Transitioned ${target.workOrderCode} to ${status}.`), ...db.auditLogs],
      });
      get().pushToast({ type: 'success', title: `${target.workOrderCode} moved to ${status}` });
    },

    archiveServiceRecord: (id, archived) => {
      const { db, activeRole } = get();
      const target = db.serviceRecords.find((s) => s.id === id);
      if (!target) return;
      commit({
        ...db,
        serviceRecords: db.serviceRecords.map((s) => (s.id === id ? { ...s, archived, status: archived ? 'Archived' : 'Scheduled', updatedAt: nowISO() } : s)),
        auditLogs: [makeAudit(activeRole, target.branchId, 'service_records', target.workOrderCode, archived ? 'Archived Record' : 'Restored Record', `${archived ? 'Archived' : 'Restored'} ${target.workOrderCode}.`), ...db.auditLogs],
      });
    },

    // ---- Module 04 ----
    saveInspection: (data) => {
      const { db, activeRole } = get();
      const duplicate = db.inspections.find(
        (i) => i.docCode.toLowerCase() === data.docCode.trim().toLowerCase() && i.id !== data.id
      );
      if (duplicate) {
        return { ok: false, error: `Document reference "${data.docCode}" already exists.` };
      }
      const ts = nowISO();
      const actor = getRoleDefinition(activeRole).actorName;
      if (data.id) {
        commit({
          ...db,
          inspections: db.inspections.map((i) => {
            if (i.id !== data.id) return i;
            return {
              ...i,
              ...data,
              updatedAt: ts,
              versionHistory: [
                ...i.versionHistory,
                {
                  version: data.documentVersion,
                  updatedAt: ts,
                  updatedBy: actor,
                  summary: data.versionSummary || 'Updated inspection documentation',
                  status: data.status,
                },
              ],
            };
          }),
          auditLogs: [makeAudit(activeRole, data.branchId, 'inspections', data.docCode, 'Updated Inspection Doc', `Updated ${data.docCode} (${data.documentVersion}).`), ...db.auditLogs],
        });
        get().pushToast({ type: 'success', title: `Document ${data.docCode} saved` });
        return { ok: true, id: data.id };
      }
      const id = uid('ins');
      const created: InspectionDocument = {
        ...data,
        id,
        archived: false,
        versionHistory: [
          {
            version: data.documentVersion || 'v1.0',
            updatedAt: ts,
            updatedBy: actor,
            summary: data.versionSummary || 'Initial demo inspection record created',
            status: data.status,
          },
        ],
        createdAt: ts,
        updatedAt: ts,
      };
      commit({
        ...db,
        inspections: [created, ...db.inspections],
        auditLogs: [makeAudit(activeRole, data.branchId, 'inspections', data.docCode, 'Created Inspection Doc', `Created ${data.docCode} (Demo Non-Certified).`), ...db.auditLogs],
      });
      get().pushToast({ type: 'success', title: `Document ${data.docCode} created` });
      return { ok: true, id };
    },

    reviewInspection: (id, status, note) => {
      const { db, activeRole } = get();
      const target = db.inspections.find((i) => i.id === id);
      if (!target) return;
      const ts = nowISO();
      const actor = getRoleDefinition(activeRole).actorName;
      const approvalText =
        status === 'Approved'
          ? `Approved by ${actor} (Demo Only — Not Safety Clearance)`
          : status === 'Rejected'
            ? `Rejected by ${actor}: ${note || 'See observation'}`
            : status === 'On Hold'
              ? `On Hold by ${actor}: ${note || 'Pending note'}`
              : `${status} by ${actor}`;

      commit({
        ...db,
        inspections: db.inspections.map((i) =>
          i.id === id
            ? {
                ...i,
                status,
                reviewer: actor,
                approvalRecord: approvalText,
                updatedAt: ts,
                versionHistory: [
                  ...i.versionHistory,
                  { version: i.documentVersion, updatedAt: ts, updatedBy: actor, summary: note || `Status changed to ${status}`, status },
                ],
              }
            : i
        ),
        auditLogs: [makeAudit(activeRole, target.branchId, 'inspections', target.docCode, `Review → ${status}`, approvalText), ...db.auditLogs],
      });
      get().pushToast({ type: 'success', title: `${target.docCode} marked ${status}` });
    },

    archiveInspection: (id, archived) => {
      const { db, activeRole } = get();
      const target = db.inspections.find((i) => i.id === id);
      if (!target) return;
      commit({
        ...db,
        inspections: db.inspections.map((i) => (i.id === id ? { ...i, archived, status: archived ? 'Archived' : 'Draft', updatedAt: nowISO() } : i)),
        auditLogs: [makeAudit(activeRole, target.branchId, 'inspections', target.docCode, archived ? 'Archived Doc' : 'Restored Doc', `${archived ? 'Archived' : 'Restored'} ${target.docCode}.`), ...db.auditLogs],
      });
    },

    // ---- Module 05 ----
    saveInventoryItem: (data) => {
      const { db, activeRole } = get();
      const dup = db.inventory.find((i) => i.sku.toLowerCase() === data.sku.trim().toLowerCase() && i.id !== data.id);
      if (dup) return { ok: false, error: `SKU "${data.sku}" already exists.` };
      const ts = nowISO();
      if (data.id) {
        const updatedList = db.inventory.map((item) => {
          if (item.id !== data.id) return item;
          const nextItem: InventoryItem = { ...item, ...data, updatedAt: ts };
          nextItem.status = deriveStockStatus(nextItem);
          return nextItem;
        });
        commit({
          ...db,
          inventory: updatedList,
          auditLogs: [makeAudit(activeRole, data.branchId, 'inventory', data.sku, 'Updated SKU', `Updated ${data.name}.`), ...db.auditLogs],
        });
        get().pushToast({ type: 'success', title: `SKU ${data.sku} updated` });
        return { ok: true, id: data.id };
      }
      const id = uid('inv');
      const created: InventoryItem = {
        ...data,
        id,
        archived: false,
        status: 'In Stock',
        createdAt: ts,
        updatedAt: ts,
      };
      created.status = deriveStockStatus(created);
      commit({
        ...db,
        inventory: [created, ...db.inventory],
        auditLogs: [makeAudit(activeRole, data.branchId, 'inventory', data.sku, 'Created SKU', `Added ${data.name} (${data.sku}).`), ...db.auditLogs],
      });
      get().pushToast({ type: 'success', title: `SKU ${data.sku} added` });
      return { ok: true, id };
    },

    recordStockMovement: ({ itemId, type, quantity, linkedJobRef, note }) => {
      const { db, activeRole } = get();
      const item = db.inventory.find((i) => i.id === itemId);
      if (!item) return { ok: false, error: 'Inventory item not found.' };
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return { ok: false, error: 'Quantity must be greater than zero.' };
      }
      const available = getAvailableStock(item);
      if ((type === 'Issue' || type === 'Hold') && quantity > available) {
        return { ok: false, error: `Insufficient available stock. Available: ${available} ${item.unit}.` };
      }
      if (type === 'Release' && quantity > item.heldQty) {
        return { ok: false, error: `Cannot release more than held quantity (${item.heldQty} ${item.unit}).` };
      }

      const nextItem: InventoryItem = { ...item, updatedAt: nowISO() };
      if (type === 'Receive') nextItem.receivedQty += quantity;
      if (type === 'Issue') nextItem.issuedQty += quantity;
      if (type === 'Return') nextItem.returnedQty += quantity;
      if (type === 'Hold') nextItem.heldQty += quantity;
      if (type === 'Release') nextItem.heldQty = Math.max(0, nextItem.heldQty - quantity);
      if (type === 'Adjustment') nextItem.receivedQty = Math.max(0, nextItem.receivedQty + quantity);
      nextItem.status = deriveStockStatus(nextItem);

      const movRef = nextRefCode('MOV', db.stockMovements.map((m) => m.refCode));
      const movement = {
        id: uid('sm'),
        refCode: movRef,
        branchId: item.branchId,
        itemId: item.id,
        type,
        quantity,
        linkedJobRef: linkedJobRef?.trim() || undefined,
        note: note.trim() || `${type} recorded`,
        recordedBy: getRoleDefinition(activeRole).actorName,
        timestamp: nowISO(),
      };

      commit({
        ...db,
        inventory: db.inventory.map((i) => (i.id === item.id ? nextItem : i)),
        stockMovements: [movement, ...db.stockMovements],
        auditLogs: [makeAudit(activeRole, item.branchId, 'inventory', item.sku, `Stock ${type}`, `${movRef}: ${quantity} ${item.unit} (${note || type}).`), ...db.auditLogs],
      });
      get().pushToast({ type: 'success', title: `${movRef}: ${type} ${quantity} ${item.unit}` });
      return { ok: true };
    },

    archiveInventoryItem: (id, archived) => {
      const { db, activeRole } = get();
      const target = db.inventory.find((i) => i.id === id);
      if (!target) return;
      commit({
        ...db,
        inventory: db.inventory.map((i) => {
          if (i.id !== id) return i;
          const next: InventoryItem = { ...i, archived, updatedAt: nowISO() };
          next.status = deriveStockStatus(next);
          return next;
        }),
        auditLogs: [makeAudit(activeRole, target.branchId, 'inventory', target.sku, archived ? 'Archived SKU' : 'Restored SKU', `${archived ? 'Archived' : 'Restored'} ${target.sku}.`), ...db.auditLogs],
      });
    },

    // ---- Module 06 ----
    saveInvoice: (params) => {
      const { db, activeRole } = get();
      if (!params.customerId) return { ok: false, error: 'Customer is required.' };
      if (!params.lineItems.length) return { ok: false, error: 'Add at least one line item.' };

      const totals = calculateInvoiceTotals(params.lineItems, params.taxRatePercent, params.extraCharges);
      const ts = nowISO();

      if (params.id) {
        const existing = db.invoices.find((inv) => inv.id === params.id);
        if (!existing) return { ok: false, error: 'Invoice not found.' };
        const balance = Math.max(0, roundMoney(totals.grandTotal - existing.paidAmount));
        commit({
          ...db,
          invoices: db.invoices.map((inv) =>
            inv.id === params.id
              ? {
                  ...inv,
                  ...params,
                  subtotal: totals.subtotal,
                  discountTotal: totals.discountTotal,
                  taxTotal: totals.taxTotal,
                  grandTotal: totals.grandTotal,
                  balance,
                  updatedAt: ts,
                }
              : inv
          ),
          auditLogs: [makeAudit(activeRole, params.branchId, 'billing', existing.invoiceCode, 'Updated Document', `Updated ${existing.invoiceCode} total to ₹${totals.grandTotal}.`), ...db.auditLogs],
        });
        get().pushToast({ type: 'success', title: `${existing.invoiceCode} updated` });
        return { ok: true, id: params.id };
      }

      const invoiceCode = params.invoiceCode?.trim() || nextRefCode(db.settings.numberPrefixes.invoice || 'BILL', db.invoices.map((i) => i.invoiceCode));
      if (db.invoices.some((i) => i.invoiceCode.toLowerCase() === invoiceCode.toLowerCase())) {
        return { ok: false, error: `Document number "${invoiceCode}" already exists.` };
      }
      const id = uid('bill');
      const created: Invoice = {
        id,
        invoiceCode,
        docType: params.docType,
        branchId: params.branchId,
        customerId: params.customerId,
        siteId: params.siteId,
        visitRef: params.visitRef,
        contractId: params.contractId,
        lineItems: params.lineItems,
        taxLabel: params.taxLabel,
        taxRatePercent: params.taxRatePercent,
        extraCharges: params.extraCharges,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxTotal: totals.taxTotal,
        grandTotal: totals.grandTotal,
        paidAmount: 0,
        balance: totals.grandTotal,
        payments: [],
        issueDate: params.issueDate,
        dueDate: params.dueDate,
        renewalTaskDate: params.renewalTaskDate,
        status: params.status,
        notes: params.notes,
        archived: false,
        createdAt: ts,
        updatedAt: ts,
      };
      commit({
        ...db,
        invoices: [created, ...db.invoices],
        auditLogs: [makeAudit(activeRole, params.branchId, 'billing', invoiceCode, `Created ${params.docType}`, `Created demo ${params.docType.toLowerCase()} ${invoiceCode} for ₹${totals.grandTotal}.`), ...db.auditLogs],
      });
      get().pushToast({ type: 'success', title: `${params.docType} ${invoiceCode} created` });
      return { ok: true, id };
    },

    recordInvoicePayment: (invoiceId, payment) => {
      const { db, activeRole } = get();
      const target = db.invoices.find((i) => i.id === invoiceId);
      if (!target) return { ok: false, error: 'Invoice not found.' };
      if (target.status === 'Void') return { ok: false, error: 'Cannot record payment on a void document.' };
      if (payment.amount <= 0) return { ok: false, error: 'Payment amount must be greater than zero.' };
      if (payment.amount > target.balance + 0.01) {
        return { ok: false, error: `Amount exceeds open balance (₹${target.balance.toFixed(2)}).` };
      }

      const existingRefs = db.invoices.flatMap((i) => i.payments.map((p) => p.refCode));
      const newPay: LocalPayment = {
        ...payment,
        id: uid('pay'),
        refCode: nextRefCode('RCPT', existingRefs),
        amount: roundMoney(payment.amount),
        recordedBy: getRoleDefinition(activeRole).actorName,
      };
      const paidAmount = roundMoney(target.paidAmount + newPay.amount);
      const balance = Math.max(0, roundMoney(target.grandTotal - paidAmount));
      const status: Invoice['status'] = balance <= 0.01 ? 'Paid' : 'Partially Paid';

      commit({
        ...db,
        invoices: db.invoices.map((i) =>
          i.id === invoiceId
            ? { ...i, payments: [...i.payments, newPay], paidAmount, balance, status, updatedAt: nowISO() }
            : i
        ),
        auditLogs: [makeAudit(activeRole, target.branchId, 'billing', target.invoiceCode, 'Recorded Local Payment', `${newPay.refCode}: ₹${newPay.amount} via ${newPay.method}.`), ...db.auditLogs],
      });
      get().pushToast({ type: 'success', title: `Payment ${newPay.refCode} recorded`, description: `Balance: ₹${balance.toFixed(2)}` });
      return { ok: true };
    },

    updateInvoiceStatus: (invoiceId, status, reason) => {
      const { db, activeRole } = get();
      const target = db.invoices.find((i) => i.id === invoiceId);
      if (!target) return;
      commit({
        ...db,
        invoices: db.invoices.map((i) =>
          i.id === invoiceId
            ? { ...i, status, notes: reason ? `${i.notes}\n[${status}] ${reason}`.trim() : i.notes, updatedAt: nowISO() }
            : i
        ),
        auditLogs: [makeAudit(activeRole, target.branchId, 'billing', target.invoiceCode, `Status → ${status}`, reason || `Updated ${target.invoiceCode} status to ${status}.`), ...db.auditLogs],
      });
      get().pushToast({ type: 'info', title: `${target.invoiceCode} marked ${status}` });
    },

    archiveInvoice: (id, archived) => {
      const { db, activeRole } = get();
      const target = db.invoices.find((i) => i.id === id);
      if (!target) return;
      commit({
        ...db,
        invoices: db.invoices.map((i) => (i.id === id ? { ...i, archived, updatedAt: nowISO() } : i)),
        auditLogs: [makeAudit(activeRole, target.branchId, 'billing', target.invoiceCode, archived ? 'Archived Document' : 'Restored Document', `${archived ? 'Archived' : 'Restored'} ${target.invoiceCode}.`), ...db.auditLogs],
      });
    },

    // ---- Communications ----
    saveCommunication: (data) => {
      const { db, activeRole } = get();
      const ts = nowISO();
      if (data.id) {
        commit({
          ...db,
          communications: db.communications.map((c) => (c.id === data.id ? { ...c, ...data, updatedAt: ts } : c)),
        });
        get().pushToast({ type: 'success', title: 'Draft updated locally' });
        return { ok: true, id: data.id };
      }
      const id = uid('comm');
      const refCode = data.refCode || nextRefCode('MSG', db.communications.map((c) => c.refCode));
      commit({
        ...db,
        communications: [{ ...data, id, refCode, createdAt: ts, updatedAt: ts }, ...db.communications],
        auditLogs: [makeAudit(activeRole, data.branchId, 'communications', refCode, 'Saved Draft', `Saved ${data.channel} draft for ${data.recipientAlias}.`), ...db.auditLogs],
      });
      get().pushToast({ type: 'success', title: `Draft ${refCode} saved (local only)` });
      return { ok: true, id };
    },

    updateCommunicationStatus: (id, status) => {
      const { db, activeRole } = get();
      const target = db.communications.find((c) => c.id === id);
      if (!target) return;
      commit({
        ...db,
        communications: db.communications.map((c) => (c.id === id ? { ...c, status, updatedAt: nowISO() } : c)),
        auditLogs: [makeAudit(activeRole, target.branchId, 'communications', target.refCode, `Status → ${status}`, 'Simulated local status change only — no external message sent.'), ...db.auditLogs],
      });
      get().pushToast({ type: 'info', title: `${target.refCode} marked ${status} (simulated)` });
    },
  };
});
