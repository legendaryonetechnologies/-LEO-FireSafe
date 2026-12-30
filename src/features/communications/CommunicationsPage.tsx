import { useMemo, useState } from 'react';
import { MessageSquareText, Plus, Copy, CheckCircle2 } from 'lucide-react';
import { filterByBranch } from '../../domain/calculations';
import type { CommunicationDraft } from '../../domain/types';
import { useAppStore } from '../../store/useAppStore';
import { formatDateTime } from '../../utils/format';
import {
  Button,
  Card,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Textarea,
} from '../../components/ui/primitives';

export function CommunicationsPage() {
  const { db, activeBranchId, saveCommunication, updateCommunicationStatus, pushToast } = useAppStore();
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    channel: 'WhatsApp Demo' as CommunicationDraft['channel'],
    recipientAlias: 'Facility Desk — CHN (Fictional)',
    subject: 'Service Due Reminder (Demo)',
    eventType: 'Service Due' as CommunicationDraft['eventType'],
    linkedRef: '',
    message: db.settings.notificationTemplates.serviceDue,
  });

  const drafts = useMemo(
    () => filterByBranch(db.communications, activeBranchId),
    [db.communications, activeBranchId]
  );

  const copyMessage = async (msg: string) => {
    try {
      await navigator.clipboard.writeText(msg);
      pushToast({ type: 'success', title: 'Draft copied to clipboard' });
    } catch {
      pushToast({ type: 'info', title: 'Select text to copy manually' });
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Communications Demo"
        description="WhatsApp notification demo & local reminder drafts. No external messages are ever sent and no real phone credentials are collected."
        actions={
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> New Draft Preview
          </Button>
        }
      />

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        <strong>Simulated Local Only:</strong> Marking a draft as &quot;Simulated Sent&quot; updates local demo history only. Zero WhatsApp, SMS, or email API connections exist.
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {drafts.map((d) => (
          <Card key={d.id} className="flex flex-col justify-between p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-red-600">{d.refCode}</span>
                <StatusBadge status={d.status} />
              </div>
              <h3 className="mt-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">{d.subject}</h3>
              <p className="text-[11px] text-zinc-500">{d.channel} · {d.recipientAlias}</p>
              <div className="mt-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-300">
                {d.message}
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-zinc-100 pt-2.5 dark:border-zinc-800">
              <span className="text-[10px] text-zinc-400">{formatDateTime(d.updatedAt)}</span>
              <div className="flex gap-1.5">
                <Button variant="ghost" size="sm" onClick={() => copyMessage(d.message)}>
                  <Copy className="h-3.5 w-3.5" /> Copy
                </Button>
                {d.status !== 'Simulated Sent' && (
                  <Button variant="outline" size="sm" onClick={() => updateCommunicationStatus(d.id, 'Simulated Sent')}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Mark Simulated
                  </Button>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Notification Draft Preview"
        subtitle="Fictional recipient alias — stored locally only."
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              onClick={() => {
                saveCommunication({
                  refCode: '',
                  branchId: activeBranchId === 'all' ? db.branches[0]?.id || 'br-chn' : activeBranchId,
                  channel: form.channel,
                  recipientAlias: form.recipientAlias,
                  subject: form.subject,
                  message: form.message,
                  eventType: form.eventType,
                  linkedRef: form.linkedRef || undefined,
                  status: 'Draft',
                });
                setModalOpen(false);
              }}
            >
              <MessageSquareText className="h-3.5 w-3.5" /> Save Draft
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Channel">
              <Select value={form.channel} onChange={(e) => setForm((p) => ({ ...p, channel: e.target.value as CommunicationDraft['channel'] }))}>
                <option value="WhatsApp Demo">WhatsApp Demo</option>
                <option value="Email Demo">Email Demo</option>
                <option value="Local Reminder">Local Reminder</option>
              </Select>
            </Field>
            <Field label="Event Type">
              <Select
                value={form.eventType}
                onChange={(e) => {
                  const ev = e.target.value as CommunicationDraft['eventType'];
                  const tpl =
                    ev === 'Renewal'
                      ? db.settings.notificationTemplates.renewal
                      : ev === 'Invoice'
                        ? db.settings.notificationTemplates.invoice
                        : ev === 'Inspection Update'
                          ? db.settings.notificationTemplates.inspectionReady
                          : db.settings.notificationTemplates.serviceDue;
                  setForm((p) => ({ ...p, eventType: ev, message: tpl }));
                }}
              >
                <option value="Service Due">Service Due</option>
                <option value="Booking">Booking</option>
                <option value="Inspection Update">Inspection Update</option>
                <option value="Renewal">Renewal</option>
                <option value="Invoice">Invoice</option>
                <option value="Follow-up">Follow-up</option>
              </Select>
            </Field>
          </div>
          <Field label="Fictional Recipient Alias" required><Input value={form.recipientAlias} onChange={(e) => setForm((p) => ({ ...p, recipientAlias: e.target.value }))} /></Field>
          <Field label="Subject" required><Input value={form.subject} onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))} /></Field>
          <Field label="Linked Ref (optional)"><Input value={form.linkedRef} onChange={(e) => setForm((p) => ({ ...p, linkedRef: e.target.value }))} placeholder="FSA-0101 / AMC-0103" /></Field>
          <Field label="Draft Message"><Textarea rows={4} value={form.message} onChange={(e) => setForm((p) => ({ ...p, message: e.target.value }))} /></Field>
        </div>
      </Modal>
    </div>
  );
}
