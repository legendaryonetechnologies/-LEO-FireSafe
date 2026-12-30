export type RoleId =
  | 'super_admin'
  | 'business_admin'
  | 'employee'
  | 'agency_owner'
  | 'service_coordinator'
  | 'technician_demo'
  | 'inventory_clerk'
  | 'documentation_reviewer';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'approve'
  | 'review'
  | 'archive'
  | 'export'
  | 'configure';

export type ModuleKey =
  | 'dashboard'
  | 'sites_equipment'
  | 'contracts'
  | 'service_records'
  | 'inspections'
  | 'inventory'
  | 'billing'
  | 'assistant'
  | 'communications'
  | 'reports'
  | 'settings';

export interface Branch {
  id: string;
  code: string;
  name: string;
  city: string;
  state: string;
  address: string;
  phonePlaceholder: string;
  active: boolean;
}

export interface Customer {
  id: string;
  refCode: string;
  name: string;
  branchId: string;
  segment: string;
  contactAlias: string;
  emailPlaceholder: string;
  phonePlaceholder: string;
  gstinDemoPlaceholder: string;
  status: 'Active' | 'Inactive' | 'Archived';
  createdAt: string;
  updatedAt: string;
}

export interface Site {
  id: string;
  refCode: string;
  customerId: string;
  branchId: string;
  name: string;
  addressLabel: string;
  zoneLabel: string;
  siteContactAlias: string;
  status: 'Active' | 'Hold' | 'Archived';
  createdAt: string;
  updatedAt: string;
}

export type EquipmentStatus =
  | 'Active'
  | 'Due Soon'
  | 'Overdue'
  | 'In Service'
  | 'Held'
  | 'Retired'
  | 'Archived';

export interface EquipmentAsset {
  id: string;
  assetCode: string; // human-readable Asset ID
  customerId: string;
  siteId: string;
  branchId: string;
  equipmentTypeLabel: string;
  serial: string;
  capacityValue: number;
  capacityUnit: string;
  locationNote: string;
  installDate: string;
  dueDate: string; // manually entered due date
  status: EquipmentStatus;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ContractStatus = 'Draft' | 'Active' | 'Renewal Due' | 'Expired' | 'Cancelled' | 'Archived';

export interface ServiceContract {
  id: string;
  agreementCode: string;
  branchId: string;
  customerId: string;
  siteId: string;
  serviceFrequency: 'Monthly' | 'Quarterly' | 'Half-Yearly' | 'Annual' | 'Custom';
  includedAssetIds: string[];
  fee: number;
  startDate: string;
  endDate: string;
  renewalDate: string;
  coordinator: string;
  scopeNote: string;
  status: ContractStatus;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ServiceRecordStatus =
  | 'Scheduled'
  | 'In Progress'
  | 'Pending Review'
  | 'Completed'
  | 'Held'
  | 'Cancelled'
  | 'Archived';

export interface ServiceRecord {
  id: string;
  workOrderCode: string;
  branchId: string;
  assetId: string;
  customerId: string;
  siteId: string;
  contractId?: string;
  visitDate: string;
  technician: string;
  serviceCategory: string;
  recordedResult: string;
  quantityNote: string;
  nextDueDate: string;
  status: ServiceRecordStatus;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type InspectionStatus = 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'On Hold' | 'Archived';

export interface ChecklistItem {
  id: string;
  label: string;
  result: 'Recorded' | 'Needs Note' | 'N/A';
  note: string;
}

export interface InspectionVersion {
  version: string;
  updatedAt: string;
  updatedBy: string;
  summary: string;
  status: InspectionStatus;
}

export interface InspectionDocument {
  id: string;
  docCode: string;
  branchId: string;
  assetId: string;
  siteId: string;
  customerId: string;
  serviceRecordId?: string;
  checklistVersion: string;
  enteredResult: string;
  observation: string;
  inspector: string;
  evidenceNote: string;
  reviewer: string;
  approvalRecord: string;
  documentVersion: string;
  checklistItems: ChecklistItem[];
  versionHistory: InspectionVersion[];
  status: InspectionStatus;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  branchId: string;
  assetTypeLabel: string;
  unit: string;
  receivedQty: number;
  heldQty: number;
  issuedQty: number;
  returnedQty: number;
  reorderLevel: number;
  unitRate: number;
  supplier: string;
  linkedJobId?: string;
  status: 'In Stock' | 'Low Stock' | 'Out of Stock' | 'Archived';
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type StockMovementType = 'Receive' | 'Issue' | 'Return' | 'Hold' | 'Release' | 'Adjustment';

export interface StockMovement {
  id: string;
  refCode: string;
  branchId: string;
  itemId: string;
  type: StockMovementType;
  quantity: number;
  linkedJobRef?: string;
  note: string;
  recordedBy: string;
  timestamp: string;
}

export type InvoiceStatus = 'Draft' | 'Posted' | 'Partially Paid' | 'Paid' | 'Void' | 'Archived';

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  rate: number;
  discountPercent: number;
}

export interface LocalPayment {
  id: string;
  refCode: string;
  amount: number;
  method: 'Bank Transfer (Demo)' | 'UPI (Demo)' | 'Cheque (Demo)' | 'Cash (Demo)';
  date: string;
  note: string;
  recordedBy: string;
}

export interface Invoice {
  id: string;
  invoiceCode: string;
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
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  paidAmount: number;
  balance: number;
  payments: LocalPayment[];
  issueDate: string;
  dueDate: string;
  renewalTaskDate?: string;
  status: InvoiceStatus;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  branchId: string;
  actorRole: RoleId;
  actorName: string;
  module: ModuleKey;
  entityRef: string;
  action: string;
  details: string;
}

export interface CommunicationDraft {
  id: string;
  refCode: string;
  branchId: string;
  channel: 'WhatsApp Demo' | 'Email Demo' | 'Local Reminder';
  recipientAlias: string;
  subject: string;
  message: string;
  eventType: 'Service Due' | 'Booking' | 'Inspection Update' | 'Renewal' | 'Invoice' | 'Follow-up';
  linkedRef?: string;
  status: 'Draft' | 'Reviewed' | 'Simulated Sent';
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  companyName: string;
  tagline: string;
  website: string;
  supportEmailPlaceholder: string;
  phonePlaceholder: string;
  addressLabel: string;
  gstinDemoPlaceholder: string;
  defaultTaxLabel: string;
  defaultTaxRatePercent: number;
  currencySymbol: string;
  currencyCode: string;
  dateFormat: 'dd MMM yyyy' | 'yyyy-MM-dd' | 'dd/MM/yyyy';
  workingHours: string;
  dueSoonDays: number;
  numberPrefixes: {
    asset: string;
    contract: string;
    workOrder: string;
    inspection: string;
    inventory: string;
    invoice: string;
  };
  equipmentTypes: string[];
  serviceCategories: string[];
  notificationTemplates: {
    serviceDue: string;
    renewal: string;
    invoice: string;
    inspectionReady: string;
  };
  theme: 'light' | 'dark';
  printFooterNote: string;
}

export interface DatabaseState {
  schemaVersion: number;
  settings: AppSettings;
  branches: Branch[];
  customers: Customer[];
  sites: Site[];
  equipment: EquipmentAsset[];
  contracts: ServiceContract[];
  serviceRecords: ServiceRecord[];
  inspections: InspectionDocument[];
  inventory: InventoryItem[];
  stockMovements: StockMovement[];
  invoices: Invoice[];
  auditLogs: AuditLogEntry[];
  communications: CommunicationDraft[];
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}
