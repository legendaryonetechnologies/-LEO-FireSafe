import { z } from 'zod';
import type { DatabaseState } from './types';

export const equipmentSchema = z.object({
  assetCode: z.string().trim().min(2, 'Asset ID is required'),
  customerId: z.string().trim().min(1, 'Customer is required'),
  siteId: z.string().trim().min(1, 'Site is required'),
  equipmentTypeLabel: z.string().trim().min(1, 'Equipment type is required'),
  serial: z.string().trim().min(2, 'Serial reference is required'),
  capacityValue: z.coerce.number().positive('Capacity must be greater than 0').max(100000, 'Capacity exceeds limit'),
  capacityUnit: z.string().trim().min(1, 'Unit is required'),
  locationNote: z.string().trim().max(400, 'Location note is too long'),
  installDate: z.string().trim().min(1, 'Install date is required'),
  dueDate: z.string().trim().min(1, 'Manually entered due date is required'),
  status: z.enum(['Active', 'Due Soon', 'Overdue', 'In Service', 'Held', 'Retired', 'Archived']),
}).refine((val) => val.dueDate >= val.installDate, {
  message: 'Due date cannot be earlier than install date',
  path: ['dueDate'],
});

export const contractSchema = z.object({
  agreementCode: z.string().trim().min(2, 'Agreement ID is required'),
  siteId: z.string().trim().min(1, 'Site is required'),
  serviceFrequency: z.enum(['Monthly', 'Quarterly', 'Half-Yearly', 'Annual', 'Custom']),
  fee: z.coerce.number().min(0, 'Fee cannot be negative').max(100000000, 'Fee exceeds limit'),
  startDate: z.string().trim().min(1, 'Start date is required'),
  endDate: z.string().trim().min(1, 'End date is required'),
  renewalDate: z.string().trim().min(1, 'Renewal date is required'),
  coordinator: z.string().trim().min(2, 'Coordinator is required'),
}).refine((val) => val.endDate >= val.startDate, {
  message: 'End date must be on or after start date',
  path: ['endDate'],
});

export const serviceRecordSchema = z.object({
  workOrderCode: z.string().trim().min(2, 'Work order reference is required'),
  assetId: z.string().trim().min(1, 'Asset is required'),
  visitDate: z.string().trim().min(1, 'Visit date is required'),
  technician: z.string().trim().min(2, 'Technician label is required'),
  serviceCategory: z.string().trim().min(1, 'Service category is required'),
  recordedResult: z.string().trim().min(2, 'Recorded result is required'),
  nextDueDate: z.string().trim().min(1, 'Next due date is required'),
}).refine((val) => val.nextDueDate >= val.visitDate, {
  message: 'Next due date cannot be earlier than visit date',
  path: ['nextDueDate'],
});

export const inspectionSchema = z.object({
  docCode: z.string().trim().min(2, 'Document reference is required'),
  assetId: z.string().trim().min(1, 'Asset is required'),
  checklistVersion: z.string().trim().min(1, 'Checklist version is required'),
  enteredResult: z.string().trim().min(1, 'Entered result is required'),
  inspector: z.string().trim().min(2, 'Inspector name is required'),
});

export const inventorySchema = z.object({
  sku: z.string().trim().min(2, 'SKU is required'),
  name: z.string().trim().min(2, 'Item name is required'),
  assetTypeLabel: z.string().trim().min(1, 'Asset type label is required'),
  unit: z.string().trim().min(1, 'Unit is required'),
  receivedQty: z.coerce.number().min(0, 'Received qty cannot be negative'),
  heldQty: z.coerce.number().min(0, 'Held qty cannot be negative'),
  issuedQty: z.coerce.number().min(0, 'Issued qty cannot be negative'),
  returnedQty: z.coerce.number().min(0, 'Returned qty cannot be negative'),
  reorderLevel: z.coerce.number().min(0, 'Reorder level cannot be negative'),
  unitRate: z.coerce.number().min(0, 'Unit rate cannot be negative'),
  supplier: z.string().trim().min(2, 'Supplier is required'),
});

export function validateBackupData(raw: unknown): { ok: true; data: DatabaseState } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Backup file must contain a JSON object.' };
  }
  const candidate = raw as Partial<DatabaseState>;
  const requiredArrays: (keyof DatabaseState)[] = [
    'branches',
    'customers',
    'sites',
    'equipment',
    'contracts',
    'serviceRecords',
    'inspections',
    'inventory',
    'stockMovements',
    'invoices',
    'auditLogs',
    'communications',
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(candidate[key])) {
      return { ok: false, error: `Missing or invalid collection: "${key}".` };
    }
  }
  if (!candidate.settings || typeof candidate.settings !== 'object') {
    return { ok: false, error: 'Missing or invalid "settings" configuration.' };
  }

  // Relationship integrity checks
  const branchIds = new Set(candidate.branches!.map((b) => b.id));
  const customerIds = new Set(candidate.customers!.map((c) => c.id));
  const siteIds = new Set(candidate.sites!.map((s) => s.id));
  const assetIds = new Set(candidate.equipment!.map((e) => e.id));

  for (const s of candidate.sites!) {
    if (!customerIds.has(s.customerId)) {
      return { ok: false, error: `Site "${s.name}" references missing customer ID "${s.customerId}".` };
    }
    if (!branchIds.has(s.branchId)) {
      return { ok: false, error: `Site "${s.name}" references missing branch ID "${s.branchId}".` };
    }
  }
  for (const eq of candidate.equipment!) {
    if (!siteIds.has(eq.siteId)) {
      return { ok: false, error: `Asset "${eq.assetCode}" references missing site ID "${eq.siteId}".` };
    }
  }
  for (const sr of candidate.serviceRecords!) {
    if (!assetIds.has(sr.assetId)) {
      return { ok: false, error: `Service record "${sr.workOrderCode}" references missing asset ID "${sr.assetId}".` };
    }
  }

  return { ok: true, data: candidate as DatabaseState };
}
