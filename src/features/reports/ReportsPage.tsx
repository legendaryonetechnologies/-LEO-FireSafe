import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { filterByBranch, getAvailableStock } from '../../domain/calculations';
import { useAppStore } from '../../store/useAppStore';
import { exportToCSV, exportToExcel, formatDate, formatINR } from '../../utils/format';
import { Button, Card, PageHeader, Tabs } from '../../components/ui/primitives';

type ReportTab = 'equipment' | 'services' | 'inventory' | 'billing';

export function ReportsPage() {
  const { db, activeBranchId, pushToast } = useAppStore();
  const [tab, setTab] = useState<ReportTab>('equipment');

  const customerMap = useMemo(() => new Map(db.customers.map((c) => [c.id, c.name])), [db.customers]);
  const siteMap = useMemo(() => new Map(db.sites.map((s) => [s.id, s.name])), [db.sites]);

  const equipmentRows = useMemo(() => {
    return filterByBranch(db.equipment, activeBranchId)
      .filter((e) => !e.archived)
      .map((e) => ({
        'Asset ID': e.assetCode,
        Customer: customerMap.get(e.customerId) || '',
        Site: siteMap.get(e.siteId) || '',
        Type: e.equipmentTypeLabel,
        Capacity: `${e.capacityValue} ${e.capacityUnit}`,
        'Due Date': e.dueDate,
        Status: e.status,
      }));
  }, [db.equipment, activeBranchId, customerMap, siteMap]);

  const serviceRows = useMemo(() => {
    return filterByBranch(db.serviceRecords, activeBranchId)
      .filter((s) => !s.archived)
      .map((s) => ({
        'Work Order': s.workOrderCode,
        Category: s.serviceCategory,
        Technician: s.technician,
        'Visit Date': s.visitDate,
        'Next Due': s.nextDueDate,
        Status: s.status,
      }));
  }, [db.serviceRecords, activeBranchId]);

  const inventoryRows = useMemo(() => {
    return filterByBranch(db.inventory, activeBranchId)
      .filter((i) => !i.archived)
      .map((i) => ({
        SKU: i.sku,
        Item: i.name,
        Received: i.receivedQty,
        Issued: i.issuedQty,
        Returned: i.returnedQty,
        Available: getAvailableStock(i),
        Value: getAvailableStock(i) * i.unitRate,
        Status: i.status,
      }));
  }, [db.inventory, activeBranchId]);

  const billingRows = useMemo(() => {
    return filterByBranch(db.invoices, activeBranchId)
      .filter((i) => !i.archived && i.status !== 'Void')
      .map((i) => ({
        Invoice: i.invoiceCode,
        Type: i.docType,
        Customer: customerMap.get(i.customerId) || '',
        Date: i.issueDate,
        Total: i.grandTotal,
        Paid: i.paidAmount,
        Balance: i.balance,
        Status: i.status,
      }));
  }, [db.invoices, activeBranchId, customerMap]);

  const activeRows =
    tab === 'equipment'
      ? equipmentRows
      : tab === 'services'
        ? serviceRows
        : tab === 'inventory'
          ? inventoryRows
          : billingRows;

  const chartData = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of activeRows) {
      const k = String((r as Record<string, unknown>).Status || 'Unknown');
      counts[k] = (counts[k] || 0) + 1;
    }
    return Object.entries(counts).map(([name, count]) => ({ name, count }));
  }, [activeRows]);

  const handleExport = (fmt: 'csv' | 'xlsx') => {
    if (fmt === 'csv') exportToCSV(`leo-firesafe-${tab}-report.csv`, activeRows);
    else exportToExcel(`leo-firesafe-${tab}-report.xlsx`, tab, activeRows);
    pushToast({ type: 'success', title: `Exported ${activeRows.length} report rows (${fmt.toUpperCase()})` });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Report Centre"
        description="Summary figures match exported rows exactly. Respects active branch selector."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> Print</Button>
            <Button variant="outline" size="sm" onClick={() => handleExport('csv')}><Download className="h-3.5 w-3.5" /> CSV</Button>
            <Button size="sm" onClick={() => handleExport('xlsx')}><Download className="h-3.5 w-3.5" /> Excel</Button>
          </>
        }
      />

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'equipment', label: 'Equipment Registry', count: equipmentRows.length },
          { value: 'services', label: 'Service & Refills', count: serviceRows.length },
          { value: 'inventory', label: 'Inventory Valuation', count: inventoryRows.length },
          { value: 'billing', label: 'Billing & Balances', count: billingRows.length },
        ]}
      />

      <Card className="p-4">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Status Breakdown</h3>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="count" fill="#c81e1e" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60">
              <tr>
                {activeRows[0] && Object.keys(activeRows[0]).map((col) => <th key={col} className="px-4 py-2.5">{col}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {activeRows.map((row, idx) => (
                <tr key={idx} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  {Object.entries(row).map(([k, v]) => (
                    <td key={k} className="px-4 py-2.5">
                      {typeof v === 'number' && /Total|Paid|Balance|Value/.test(k)
                        ? formatINR(v, db.settings.currencySymbol)
                        : /Date|Due/.test(k)
                          ? formatDate(String(v))
                          : String(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
