import { BellRing, CalendarPlus, PhoneCall, RefreshCcw, Send } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Link } from 'wouter';

import { BookingDialog } from '@/components/forms';
import { Avatar, Badge, Button, Card, Checkbox, EmptyState, PageHeader, Stat, Table, Tabs } from '@/components/ui';
import { followUpsDue, sendMessage } from '@/store/actions';
import { can, db, useDB } from '@/store/db';
import { fmtDate, todayISO, dayOffset } from '@/lib/utils';

export default function Recall() {
  const s = useDB();
  const [tab, setTab] = useState<'overdue' | 'week' | 'month'>('overdue');
  const [selected, setSelected] = useState<string[]>([]);
  const [bookFor, setBookFor] = useState<string | undefined>();
  const today = todayISO();
  const all = useMemo(() => followUpsDue(30), [s.prescriptions, s.appointments]); // eslint-disable-line react-hooks/exhaustive-deps
  const week = dayOffset(7);
  const rows = all.filter((r) => (tab === 'overdue' ? r.due < today : tab === 'week' ? r.due >= today && r.due <= week : r.due >= today));
  const contacted = new Set(s.audit.filter((a) => a.action === 'recall-contact' && a.at.slice(0, 10) === today).map((a) => a.entityId));

  const remind = (ids: string[]) => {
    let sent = 0, blocked = 0;
    ids.forEach((pid) => {
      const p = s.patients.find((x) => x.id === pid);
      const r = all.find((x) => x.rx.patientId === pid);
      if (!p || !r) return;
      const tpl = s.messageTemplates.find((m) => m.purpose === 'follow-up');
      const body = (tpl?.en ?? '').replace('{{name}}', p.name).replace('{{date}}', fmtDate(r.due)).replace('{{phone}}', s.chambers[0].phone);
      const m = sendMessage(p, 'follow-up', body);
      if (m.status === 'blocked') blocked++;
      else sent++;
    });
    toast.success(`${sent} reminder(s) queued${blocked ? ` • ${blocked} blocked (no consent)` : ''}`);
    setSelected([]);
  };

  return (
    <div>
      <PageHeader title="Follow-up recall" subtitle="Patients whose follow-up date from their last prescription is due, with no visit booked yet. Reminders respect consent." actions={selected.length > 0 && can(s, 'messages.view') && <Button variant="primary" icon={<Send />} onClick={() => remind(selected)}>Send reminder to {selected.length}</Button>} />
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Stat label="Overdue" value={all.filter((r) => r.due < today).length} tone="red" icon={<BellRing />} onClick={() => setTab('overdue')} />
        <Stat label="Due this week" value={all.filter((r) => r.due >= today && r.due <= week).length} tone="amber" icon={<RefreshCcw />} onClick={() => setTab('week')} />
        <Stat label="Due in 30 days" value={all.filter((r) => r.due >= today).length} icon={<CalendarPlus />} onClick={() => setTab('month')} />
      </div>
      <Card>
        <div className="border-b border-line p-4"><Tabs value={tab} onChange={(v) => { setTab(v); setSelected([]); }} tabs={[{ value: 'overdue', label: 'Overdue' }, { value: 'week', label: 'This week' }, { value: 'month', label: 'Next 30 days' }]} /></div>
        {rows.length ? (
          <Table>
            <thead><tr><th className="w-10"><Checkbox checked={selected.length === rows.length} onChange={(v) => setSelected(v ? rows.map((r) => r.rx.patientId) : [])} /></th><th>Patient</th><th>Last prescription</th><th>Follow-up due</th><th>Consent</th><th /></tr></thead>
            <tbody>
              {rows.map(({ rx, due }) => {
                const p = s.patients.find((x) => x.id === rx.patientId)!;
                return (
                  <tr key={rx.id}>
                    <td><Checkbox checked={selected.includes(p.id)} onChange={(v) => setSelected(v ? [...selected, p.id] : selected.filter((x) => x !== p.id))} /></td>
                    <td><Link href={`/patients/${p.id}`} className="flex items-center gap-2.5 hover:underline"><Avatar name={p.name} size="sm" /><div><div className="font-medium">{p.name}</div><div className="text-xs text-muted">{p.phone}</div></div></Link></td>
                    <td><Link href={`/prescriptions/${rx.id}`} className="hover:underline">{fmtDate(rx.date)}</Link><div className="text-xs text-muted">{rx.data.diagnoses[0]?.text} • {rx.data.followUp.note}</div></td>
                    <td><Badge tone={due < today ? 'red' : 'amber'}>{fmtDate(due)}</Badge></td>
                    <td className="text-xs">{p.consent.sms ? <Badge tone="green">SMS ✓</Badge> : <Badge tone="red">No SMS consent</Badge>}</td>
                    <td className="whitespace-nowrap text-right">
                      {contacted.has(p.id) && <Badge tone="teal" className="mr-2">Called today</Badge>}
                      <Button size="xs" variant="ghost" icon={<PhoneCall />} onClick={() => { db.logAudit('recall-contact', 'patients', `Called ${p.name} about follow-up`, p.id); toast.success('Marked as contacted'); }}>Called</Button>
                      <Button size="xs" variant="ghost" icon={<Send />} onClick={() => remind([p.id])}>Remind</Button>
                      {can(s, 'appointments.manage') && <Button size="xs" variant="soft" icon={<CalendarPlus />} onClick={() => setBookFor(p.id)}>Book</Button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : (
          <EmptyState icon={<RefreshCcw />} title="Nobody to recall here" description="All follow-ups in this range are booked or completed." />
        )}
      </Card>
      <BookingDialog open={!!bookFor} onClose={() => setBookFor(undefined)} patientId={bookFor} />
    </div>
  );
}
