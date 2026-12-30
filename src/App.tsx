import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { SitesEquipmentPage } from './features/sites-equipment/SitesEquipmentPage';
import { ContractsPage } from './features/contracts/ContractsPage';
import { ServiceRecordsPage } from './features/service-records/ServiceRecordsPage';
import { InspectionsPage } from './features/inspections/InspectionsPage';
import { InventoryPage } from './features/inventory/InventoryPage';
import { BillingPage } from './features/billing/BillingPage';
import { AssistantPage } from './features/assistant/AssistantPage';
import { CommunicationsPage } from './features/communications/CommunicationsPage';
import { ReportsPage } from './features/reports/ReportsPage';
import { SettingsPage } from './features/settings/SettingsPage';

export function App() {
  return (
    <BrowserRouter>
      <AppShell>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/sites-equipment" element={<SitesEquipmentPage />} />
          <Route path="/contracts" element={<ContractsPage />} />
          <Route path="/service-records" element={<ServiceRecordsPage />} />
          <Route path="/inspections" element={<InspectionsPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/billing" element={<BillingPage />} />
          <Route path="/assistant" element={<AssistantPage />} />
          <Route path="/communications" element={<CommunicationsPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
}

export default App;
