import type { ModuleKey, PermissionAction, RoleId } from './types';

export interface RoleDefinition {
  id: RoleId;
  label: string;
  shortLabel: string;
  description: string;
  actorName: string;
  isSystemRole: boolean;
}

export const ROLE_DEFINITIONS: RoleDefinition[] = [
  {
    id: 'super_admin',
    label: 'Super Admin (Demo)',
    shortLabel: 'Super Admin',
    description: 'Full access across all branches, modules, approvals, exports and settings.',
    actorName: 'Arunachalam M. (Admin)',
    isSystemRole: true,
  },
  {
    id: 'business_admin',
    label: 'Business Admin (Demo)',
    shortLabel: 'Business Admin',
    description: 'Manages daily operations, records, approvals, billing and reporting.',
    actorName: 'Kavitha R. (Business Admin)',
    isSystemRole: true,
  },
  {
    id: 'agency_owner',
    label: 'Agency Owner',
    shortLabel: 'Agency Owner',
    description: 'Executive oversight of all branches, contracts, invoices, reviews and settings.',
    actorName: 'Senthil Kumar P. (Owner)',
    isSystemRole: false,
  },
  {
    id: 'service_coordinator',
    label: 'Service Coordinator',
    shortLabel: 'Coordinator',
    description: 'Schedules contracts, visits, technician assignments and communications.',
    actorName: 'Priya Dharshini S.',
    isSystemRole: false,
  },
  {
    id: 'technician_demo',
    label: 'Technician Demo',
    shortLabel: 'Technician',
    description: 'Logs visit records, refill entries, and draft inspection checklists.',
    actorName: 'Karthik V. (Tech)',
    isSystemRole: false,
  },
  {
    id: 'inventory_clerk',
    label: 'Inventory Clerk',
    shortLabel: 'Inventory Clerk',
    description: 'Tracks consumables, receipts, issues, returns and stock ledger movements.',
    actorName: 'Murugan T. (Store)',
    isSystemRole: false,
  },
  {
    id: 'documentation_reviewer',
    label: 'Documentation Reviewer',
    shortLabel: 'Doc Reviewer',
    description: 'Reviews, approves, holds or rejects inspection documentation versions.',
    actorName: 'Lakshmi Narayanan K.',
    isSystemRole: false,
  },
  {
    id: 'employee',
    label: 'Employee (Demo)',
    shortLabel: 'Employee',
    description: 'Standard read and limited entry access for day-to-day administrative checks.',
    actorName: 'Deepak S. (Staff)',
    isSystemRole: true,
  },
];

const ALL_ACTIONS: PermissionAction[] = [
  'view',
  'create',
  'edit',
  'approve',
  'review',
  'archive',
  'export',
  'configure',
];

const ALL_MODULES: ModuleKey[] = [
  'dashboard',
  'sites_equipment',
  'contracts',
  'service_records',
  'inspections',
  'inventory',
  'billing',
  'assistant',
  'communications',
  'reports',
  'settings',
];

function fullAccess(): Record<ModuleKey, PermissionAction[]> {
  return ALL_MODULES.reduce((acc, m) => {
    acc[m] = [...ALL_ACTIONS];
    return acc;
  }, {} as Record<ModuleKey, PermissionAction[]>);
}

export const PERMISSIONS_MATRIX: Record<RoleId, Record<ModuleKey, PermissionAction[]>> = {
  super_admin: fullAccess(),
  agency_owner: fullAccess(),
  business_admin: {
    dashboard: ['view', 'export'],
    sites_equipment: ['view', 'create', 'edit', 'archive', 'export'],
    contracts: ['view', 'create', 'edit', 'approve', 'archive', 'export'],
    service_records: ['view', 'create', 'edit', 'approve', 'archive', 'export'],
    inspections: ['view', 'create', 'edit', 'review', 'approve', 'archive', 'export'],
    inventory: ['view', 'create', 'edit', 'archive', 'export'],
    billing: ['view', 'create', 'edit', 'approve', 'archive', 'export'],
    assistant: ['view'],
    communications: ['view', 'create', 'edit'],
    reports: ['view', 'export'],
    settings: ['view', 'configure'],
  },
  service_coordinator: {
    dashboard: ['view'],
    sites_equipment: ['view', 'create', 'edit', 'export'],
    contracts: ['view', 'create', 'edit', 'export'],
    service_records: ['view', 'create', 'edit', 'approve', 'export'],
    inspections: ['view', 'create', 'edit'],
    inventory: ['view'],
    billing: ['view', 'create'],
    assistant: ['view'],
    communications: ['view', 'create', 'edit'],
    reports: ['view', 'export'],
    settings: [],
  },
  technician_demo: {
    dashboard: ['view'],
    sites_equipment: ['view'],
    contracts: ['view'],
    service_records: ['view', 'create', 'edit'],
    inspections: ['view', 'create', 'edit'],
    inventory: ['view'],
    billing: [],
    assistant: ['view'],
    communications: ['view'],
    reports: [],
    settings: [],
  },
  inventory_clerk: {
    dashboard: ['view'],
    sites_equipment: ['view'],
    contracts: [],
    service_records: ['view'],
    inspections: [],
    inventory: ['view', 'create', 'edit', 'archive', 'export'],
    billing: [],
    assistant: ['view'],
    communications: [],
    reports: ['view', 'export'],
    settings: [],
  },
  documentation_reviewer: {
    dashboard: ['view'],
    sites_equipment: ['view'],
    contracts: ['view'],
    service_records: ['view'],
    inspections: ['view', 'review', 'approve', 'export'],
    inventory: [],
    billing: [],
    assistant: ['view'],
    communications: ['view', 'create'],
    reports: ['view', 'export'],
    settings: [],
  },
  employee: {
    dashboard: ['view'],
    sites_equipment: ['view', 'create'],
    contracts: ['view'],
    service_records: ['view', 'create'],
    inspections: ['view'],
    inventory: ['view'],
    billing: ['view'],
    assistant: ['view'],
    communications: ['view'],
    reports: ['view'],
    settings: [],
  },
};

export function hasPermission(role: RoleId, module: ModuleKey, action: PermissionAction): boolean {
  const allowed = PERMISSIONS_MATRIX[role]?.[module] ?? [];
  return allowed.includes(action);
}

export function getRoleDefinition(role: RoleId): RoleDefinition {
  return ROLE_DEFINITIONS.find((r) => r.id === role) ?? ROLE_DEFINITIONS[0];
}
