import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, Send, ArrowRight, Info } from 'lucide-react';
import {
  computeDashboardKPIs,
  deriveStockStatus,
  filterByBranch,
  getAvailableStock,
  getEquipmentDueBucket,
} from '../../domain/calculations';
import { useAppStore } from '../../store/useAppStore';
import { formatDate, formatINR } from '../../utils/format';
import { Button, Card, Input, PageHeader } from '../../components/ui/primitives';

interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  appliedFilter?: string;
  links?: { label: string; sub: string; route: string }[];
  abstained?: boolean;
}

const SUGGESTED_QUESTIONS = [
  'Which equipment assets are overdue right now?',
  'How many service tickets are open?',
  'Show low stock or out-of-stock inventory SKUs',
  'What inspection documents are pending review?',
  'Which contracts are due for renewal?',
  'Summarize open invoice balances',
];

export function AssistantPage() {
  const navigate = useNavigate();
  const { db, activeBranchId } = useAppStore();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hello! I am the simulated local assistant for LEO FireSafe. I answer strictly from your locally stored demo records using deterministic keyword filters — no external AI, predictions, or safety advice.',
      appliedFilter: `Active branch scope: ${activeBranchId === 'all' ? 'All Branches' : db.branches.find((b) => b.id === activeBranchId)?.name || activeBranchId}`,
    },
  ]);

  const answerQuery = (question: string) => {
    const q = question.trim();
    if (!q) return;
    const lower = q.toLowerCase();
    const kpis = computeDashboardKPIs(db, activeBranchId);
    const branchLabel = activeBranchId === 'all' ? 'All Branches' : db.branches.find((b) => b.id === activeBranchId)?.code || activeBranchId;

    let reply: AssistantMessage;

    if (/overdue|due|expir/.test(lower) && !/contract|renewal|invoice/.test(lower)) {
      const matches = filterByBranch(db.equipment, activeBranchId)
        .filter((e) => !e.archived && getEquipmentDueBucket(e, db.settings.dueSoonDays) !== 'scheduled')
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      reply = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: `Found ${matches.length} asset(s) flagged as overdue or due within ${db.settings.dueSoonDays} days (${kpis.equipmentOverdue} overdue out of ${kpis.equipmentTotal} active assets).`,
        appliedFilter: `Branch: ${branchLabel} · Equipment not archived · Due bucket ∈ {overdue, due_soon}`,
        links: matches.slice(0, 6).map((e) => ({
          label: `${e.assetCode} (${e.status})`,
          sub: `Due ${formatDate(e.dueDate)} · ${e.equipmentTypeLabel}`,
          route: `/sites-equipment?asset=${e.id}`,
        })),
      };
    } else if (/service|ticket|work order|visit|refill/.test(lower)) {
      const open = filterByBranch(db.serviceRecords, activeBranchId).filter(
        (s) => !s.archived && ['Scheduled', 'In Progress', 'Pending Review', 'Held'].includes(s.status)
      );
      reply = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: `There are ${open.length} open service ticket(s) and ${kpis.refillRecordsTotal} total refill-tagged record(s) in the current scope.`,
        appliedFilter: `Branch: ${branchLabel} · Service status ∈ {Scheduled, In Progress, Pending Review, Held}`,
        links: open.slice(0, 6).map((s) => ({
          label: `${s.workOrderCode} — ${s.status}`,
          sub: `${s.serviceCategory} · Visit ${formatDate(s.visitDate)}`,
          route: `/service-records?id=${s.id}`,
        })),
      };
    } else if (/stock|inventory|sku|low|workshop/.test(lower)) {
      const low = filterByBranch(db.inventory, activeBranchId).filter(
        (i) => !i.archived && deriveStockStatus(i) !== 'In Stock'
      );
      reply = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: `Total available stock across active SKUs is ${kpis.assetStockAvailable} units. ${low.length} SKU(s) are currently Low Stock or Out of Stock.`,
        appliedFilter: `Branch: ${branchLabel} · Inventory status ∈ {Low Stock, Out of Stock}`,
        links: low.slice(0, 6).map((i) => ({
          label: `${i.sku} — ${i.status}`,
          sub: `${i.name} · Available: ${getAvailableStock(i)} ${i.unit}`,
          route: '/inventory',
        })),
      };
    } else if (/inspect|doc|review|checklist|approval/.test(lower)) {
      const pending = filterByBranch(db.inspections, activeBranchId).filter(
        (i) => !i.archived && ['Draft', 'Submitted', 'On Hold'].includes(i.status)
      );
      reply = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: `There are ${pending.length} inspection documentation record(s) awaiting review or completion (Draft, Submitted, or On Hold).`,
        appliedFilter: `Branch: ${branchLabel} · Inspection status ∈ {Draft, Submitted, On Hold}`,
        links: pending.slice(0, 6).map((d) => ({
          label: `${d.docCode} (${d.status})`,
          sub: `${d.checklistVersion} · ${d.inspector}`,
          route: `/inspections?id=${d.id}`,
        })),
      };
    } else if (/contract|renewal|amc/.test(lower)) {
      const renewals = filterByBranch(db.contracts, activeBranchId).filter(
        (c) => !c.archived && (c.status === 'Renewal Due' || c.status === 'Expired')
      );
      reply = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: `Found ${kpis.renewalsUpcoming} upcoming contract renewal(s) in the dashboard window (${renewals.length} currently marked Renewal Due or Expired).`,
        appliedFilter: `Branch: ${branchLabel} · Contracts status ∈ {Renewal Due, Expired}`,
        links: renewals.slice(0, 6).map((c) => ({
          label: `${c.agreementCode} — ${c.status}`,
          sub: `Renewal ${formatDate(c.renewalDate)} · ${formatINR(c.fee)}`,
          route: `/contracts?id=${c.id}`,
        })),
      };
    } else if (/invoice|bill|balance|payment|outstanding|revenue/.test(lower)) {
      const openInv = filterByBranch(db.invoices, activeBranchId).filter(
        (i) => !i.archived && i.docType === 'Invoice' && i.status !== 'Void' && i.balance > 0
      );
      reply = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: `Open invoice balance is ${formatINR(kpis.outstandingAmount)} across ${openInv.length} unpaid/partially paid demo invoice(s). Total local payments recorded: ${formatINR(kpis.collectedAmount)}.`,
        appliedFilter: `Branch: ${branchLabel} · docType = Invoice · status ≠ Void · balance > 0`,
        links: openInv.slice(0, 6).map((i) => ({
          label: `${i.invoiceCode} — ${i.status}`,
          sub: `Balance: ${formatINR(i.balance)} · Due ${formatDate(i.dueDate)}`,
          route: `/billing?id=${i.id}`,
        })),
      };
    } else {
      reply = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        abstained: true,
        text: 'I cannot answer that question because this simulated local assistant only supports deterministic lookups on stored LEO FireSafe records (equipment due dates, service tickets, inventory stock, document reviews, contract renewals, and demo invoices). I do not provide safety advice, predictions, or external AI answers.',
        appliedFilter: 'No matching rule-based filter found.',
      };
    }

    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: q },
      reply,
    ]);
    setInput('');
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Local Assistant Demo"
        description="Simulated local assistant — no external AI. Uses transparent rule-based filters over your stored demo records."
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="flex flex-col p-4 lg:col-span-8 min-h-[480px]">
          <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <Info className="h-3.5 w-3.5 shrink-0" />
            <span><strong>Simulated local assistant — no external AI.</strong> Read-only queries; never mutates data automatically or gives safety clearance.</span>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto pr-1 max-h-[420px]">
            {messages.map((m) => (
              <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                <div
                  className={
                    m.role === 'user'
                      ? 'max-w-[82%] rounded-xl bg-red-600 px-3.5 py-2.5 text-xs text-white'
                      : 'max-w-[90%] rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-200'
                  }
                >
                  <p className="leading-relaxed">{m.text}</p>
                  {m.appliedFilter && (
                    <div className="mt-2 rounded bg-white/80 px-2 py-1 text-[10px] font-mono text-zinc-500 dark:bg-zinc-900">
                      Filter: {m.appliedFilter}
                    </div>
                  )}
                  {m.links && m.links.length > 0 && (
                    <div className="mt-2.5 space-y-1">
                      {m.links.map((lnk) => (
                        <button
                          key={lnk.route + lnk.label}
                          type="button"
                          onClick={() => navigate(lnk.route)}
                          className="flex w-full items-center justify-between rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-left hover:border-red-400 dark:border-zinc-700 dark:bg-zinc-900 cursor-pointer"
                        >
                          <div>
                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">{lnk.label}</div>
                            <div className="text-[10px] text-zinc-500">{lnk.sub}</div>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 text-red-600" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              answerQuery(input);
            }}
            className="mt-3 flex gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about overdue assets, open tickets, low stock, pending docs, renewals, invoices…"
              className="text-xs"
            />
            <Button type="submit" size="sm">
              <Send className="h-3.5 w-3.5" /> Ask
            </Button>
          </form>
        </Card>

        <Card className="p-4 lg:col-span-4 space-y-3">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-red-600" />
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Suggested Questions</h3>
          </div>
          <p className="text-[11px] text-zinc-500">Click any prompt to query your current branch scope:</p>
          <div className="space-y-2">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => answerQuery(q)}
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50/60 px-3 py-2 text-left text-xs text-zinc-700 hover:border-red-300 hover:bg-red-50/40 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-300 cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
