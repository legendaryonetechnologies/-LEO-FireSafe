import { differenceInCalendarDays, isValid, parseISO } from 'date-fns';
import type {
  DatabaseState,
  EquipmentAsset,
  InventoryItem,
  InvoiceLineItem,
} from './types';
import { roundMoney } from '../utils/format';

export interface InvoiceTotalsPreview {
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  taxTotal: number;
  cgst: number;
  sgst: number;
  grandTotal: number;
}

export function calculateInvoiceTotals(
  lineItems: InvoiceLineItem[],
  taxRatePercent: number,
  extraCharges: number = 0
): InvoiceTotalsPreview {
  let subtotal = 0;
  let discountTotal = 0;

  for (const line of lineItems) {
    const qty = Math.max(0, Number(line.quantity) || 0);
    const rate = Math.max(0, Number(line.rate) || 0);
    const discPct = Math.min(100, Math.max(0, Number(line.discountPercent) || 0));
    const lineGross = roundMoney(qty * rate);
    const lineDisc = roundMoney(lineGross * (discPct / 100));
    subtotal = roundMoney(subtotal + lineGross);
    discountTotal = roundMoney(discountTotal + lineDisc);
  }

  const safeExtra = Math.max(0, roundMoney(Number(extraCharges) || 0));
  const taxableAmount = Math.max(0, roundMoney(subtotal - discountTotal + safeExtra));
  const safeTaxRate = Math.min(100, Math.max(0, Number(taxRatePercent) || 0));
  const taxTotal = roundMoney(taxableAmount * (safeTaxRate / 100));
  const cgst = roundMoney(taxTotal / 2);
  const sgst = roundMoney(taxTotal - cgst);
  const grandTotal = roundMoney(taxableAmount + taxTotal);

  return {
    subtotal,
    discountTotal,
    taxableAmount,
    taxTotal,
    cgst,
    sgst,
    grandTotal,
  };
}

export function getAvailableStock(item: Pick<InventoryItem, 'receivedQty' | 'issuedQty' | 'returnedQty' | 'heldQty'>): number {
  return Math.max(0, item.receivedQty - item.issuedQty + item.returnedQty - item.heldQty);
}

export function getOnHandStock(item: Pick<InventoryItem, 'receivedQty' | 'issuedQty' | 'returnedQty'>): number {
  return Math.max(0, item.receivedQty - item.issuedQty + item.returnedQty);
}

export function deriveStockStatus(item: InventoryItem): InventoryItem['status'] {
  if (item.archived) return 'Archived';
  const available = getAvailableStock(item);
  if (available <= 0) return 'Out of Stock';
  if (available <= item.reorderLevel) return 'Low Stock';
  return 'In Stock';
}

export function daysUntil(dateStr: string | undefined, referenceDate: Date = new Date()): number | null {
  if (!dateStr) return null;
  const parsed = parseISO(dateStr);
  if (!isValid(parsed)) return null;
  return differenceInCalendarDays(parsed, referenceDate);
}

export function getEquipmentDueBucket(asset: EquipmentAsset, dueSoonDays: number = 30): 'overdue' | 'due_soon' | 'scheduled' | 'archived' {
  if (asset.archived || asset.status === 'Retired' || asset.status === 'Archived') return 'archived';
  if (asset.status === 'Overdue') return 'overdue';
  const diff = daysUntil(asset.dueDate);
  if (diff !== null && diff < 0) return 'overdue';
  if (diff !== null && diff <= dueSoonDays) return 'due_soon';
  return 'scheduled';
}

export function filterByBranch<T extends { branchId: string }>(items: T[], activeBranchId: string): T[] {
  if (!activeBranchId || activeBranchId === 'all') return items;
  return items.filter((item) => item.branchId === activeBranchId);
}

export interface DashboardKPIs {
  equipmentTotal: number;
  equipmentDue: number;
  equipmentOverdue: number;
  serviceTicketsOpen: number;
  refillRecordsTotal: number;
  assetStockAvailable: number;
  lowStockSkus: number;
  documentReviewsPending: number;
  renewalsUpcoming: number;
  outstandingAmount: number;
  collectedAmount: number;
}

export function computeDashboardKPIs(state: DatabaseState, activeBranchId: string = 'all'): DashboardKPIs {
  const dueSoonDays = state.settings.dueSoonDays ?? 30;
  const equipment = filterByBranch(state.equipment, activeBranchId).filter((e) => !e.archived);
  const contracts = filterByBranch(state.contracts, activeBranchId).filter((c) => !c.archived);
  const services = filterByBranch(state.serviceRecords, activeBranchId).filter((s) => !s.archived);
  const inspections = filterByBranch(state.inspections, activeBranchId).filter((i) => !i.archived);
  const inventory = filterByBranch(state.inventory, activeBranchId).filter((i) => !i.archived);
  const invoices = filterByBranch(state.invoices, activeBranchId).filter((inv) => !inv.archived && inv.status !== 'Void');

  let equipmentDue = 0;
  let equipmentOverdue = 0;
  for (const a of equipment) {
    const bucket = getEquipmentDueBucket(a, dueSoonDays);
    if (bucket === 'overdue') {
      equipmentOverdue += 1;
      equipmentDue += 1;
    } else if (bucket === 'due_soon') {
      equipmentDue += 1;
    }
  }

  const serviceTicketsOpen = services.filter((s) =>
    s.status === 'Scheduled' || s.status === 'In Progress' || s.status === 'Pending Review' || s.status === 'Held'
  ).length;

  const refillRecordsTotal = services.filter((s) =>
    s.serviceCategory.toLowerCase().includes('refill') || s.quantityNote.trim().length > 0
  ).length;

  const assetStockAvailable = inventory.reduce((sum, item) => sum + getAvailableStock(item), 0);
  const lowStockSkus = inventory.filter((item) => deriveStockStatus(item) !== 'In Stock').length;

  const documentReviewsPending = inspections.filter((d) =>
    d.status === 'Submitted' || d.status === 'On Hold' || d.status === 'Draft'
  ).length;

  const renewalsUpcoming = contracts.filter((c) => {
    if (c.status === 'Renewal Due') return true;
    if (c.status !== 'Active') return false;
    const d = daysUntil(c.renewalDate);
    return d !== null && d <= 45;
  }).length;

  const outstandingAmount = roundMoney(
    invoices
      .filter((inv) => inv.docType === 'Invoice' && inv.status !== 'Draft')
      .reduce((sum, inv) => sum + Math.max(0, inv.balance), 0)
  );

  const collectedAmount = roundMoney(
    invoices
      .filter((inv) => inv.docType === 'Invoice')
      .reduce((sum, inv) => sum + Math.max(0, inv.paidAmount), 0)
  );

  return {
    equipmentTotal: equipment.length,
    equipmentDue,
    equipmentOverdue,
    serviceTicketsOpen,
    refillRecordsTotal,
    assetStockAvailable,
    lowStockSkus,
    documentReviewsPending,
    renewalsUpcoming,
    outstandingAmount,
    collectedAmount,
  };
}
